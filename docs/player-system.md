# 玩家系统：账户、战绩与房间大厅

jubensha 的玩家系统由两个模块组成：

- `engine/players.py` —— 账户与战绩持久化（JSON 文件）
- `engine/room.py` —— 房间大厅（运行时状态，不持久化）

本机热座入口：`python -m engine.lobby`。

## 一、账户与战绩

### PlayerAccount 字段

| 字段 | 说明 |
|---|---|
| `player_id` | 玩家编号，uuid4 前 8 位（如 `a3f9c2d1`） |
| `nickname` | 昵称，全局唯一（重复注册抛 `NicknameTakenError`） |
| `created_at` | 注册时间，ISO8601 |
| `stats` | `PlayerStats`，累计战绩 |

### PlayerStats 字段

| 字段 | 说明 |
|---|---|
| `games_played` | 总场次 |
| `games_as_murderer` | 扮演凶手的场次 |
| `votes_correct_murderer` | 投对凶手的次数 |
| `votes_correct_method` | 投对手法的次数 |
| `votes_correct_motive` | 投对动机的次数 |
| `total_score` | 累计得分 |
| `best_score` | 单局最佳得分 |

只读派生属性（均处理除零，0 场返回 0.0）：

- `win_rate` —— 投凶正确率 = `votes_correct_murderer / games_played`
- `accuracy` —— 综合正确率 = 三项命中总数 / `games_played × 3`
- `average_score` —— 场均得分 = `total_score / games_played`

### PlayerStore API

```python
from engine import PlayerStore

store = PlayerStore()                      # 默认 data/players.json，目录自动创建
store = PlayerStore("/tmp/players.json")   # 也可指定路径（测试用）

acc = store.register("小明")                # 重复昵称抛 NicknameTakenError
store.get_by_id(acc.player_id)             # 不存在抛 PlayerNotFoundError
store.get_by_nickname("小明")
store.list_all()
store.record_result(acc.player_id, score=3, was_murderer=False,
                    hit_murderer=True, hit_method=True, hit_motive=True)
store.delete(acc.player_id)
```

持久化细节：每次变更立即落盘；写入采用「临时文件 + `os.replace`」的原子方式，避免写一半损坏数据。文件为 UTF-8 中文可读 JSON。

## 二、房间生命周期

```
                    create_room（创建者自动入座并成为房主）
                              │
                              ▼
        ┌───────────────  waiting  ◄───────────────────┐
        │              （组织阶段）                      │
        │   join_room      加入（满员/已开始拒绝，重复加入幂等） │
        │   leave_room     离开（人走空 → 房间销毁；       │
        │                       房主走 → 最早入座者接任）   │
        │   set_ready      准备 / 取消准备                │
        │   kick           房主踢人                       │
        │   choose_character   choice 模式：玩家自选角色   │
        │   assign_character   host 模式：房主指派角色     │
        │                     │ start_game（仅房主）        │
        │                     │ 校验：人数 ≥ 剧本 min、全员已准备、│
        │                     │ choice/host 模式全员有角色   │
        └─────────────────────┼──────────────────────────┘
                              ▼
                          playing  ── 引擎对局（搜证/讨论/投票/复盘）
                              │ finish_game（引擎到 REVEAL 后调用）
                              │ 每个座位的得分/命中/是否凶手
                              │ 写入 PlayerStore.record_result
                              ▼
                          finished（可查看结算，之后可各自离开）
```

## 三、三种角色分配模式

| 模式 | 说明 | 开局校验 |
|---|---|---|
| `random` 随机分配 | 开局时由 RoomManager 洗牌后按座位顺序分配（注入 seed 可复现） | 无额外要求 |
| `choice` 玩家自选 | 等待阶段玩家各自 `choose_character`，先选先得，冲突报错 | 全员都有角色 |
| `host` 房主指派 | 等待阶段房主用 `assign_character` 逐人指派 | 全员都有角色 |

未被玩家扮演的角色自动成为 NPC（由主持人/AI 扮演）。

## 四、Hermes 联机模式：DM 如何用玩家系统管理远程玩家

Hermes Agent 当主持人时（见 `skills/jubensha-dm`），玩家系统就是 DM 的"登记簿"：

1. **报道**：玩家通过网关私聊 DM 昵称，DM 调 `PlayerStore.get_by_nickname` 识别老玩家并展示战绩，或 `register` 注册新玩家。玩家的 `player_id` 与网关身份绑定，后续私密内容（私密剧本、搜证所得、投票）都按 `player_id` 定向私聊。
2. **建房**：DM 用 `RoomManager`（可注入 seed 的 `random.Random`）`create_room`，把房间码发到群里；玩家报房间码即 `join_room`。
3. **组织**：DM 依据玩家私聊操作 `set_ready` / `choose_character` / `assign_character` / `kick`，全程只读 Room 状态回答"还有谁没准备"。
4. **开局**：`start_game` 返回引擎实例，此后一切 GameState 以引擎为准（呼应 jubensha-dm 的铁律 4）。
5. **结算**：REVEAL 后 `finish_game(code, store)` 自动写战绩并返回排行榜文本，DM 直接转发到群里。

```python
import random
from engine import PlayerStore, RoomManager

store = PlayerStore("data/players.json")
manager = RoomManager(random.Random(2025))

host = store.register("小明")
room = manager.create_room(host, "stories/wusuo-shanzhuang/script.json", "choice")
# ...其他玩家 join_room(room.code, account)、choose_character、set_ready...
engine = manager.start_game(room.code, host.player_id)
# ...DM 按引擎阶段主持，私聊分发私密信息...
summary = manager.finish_game(room.code, store)  # REVEAL 之后
print(summary)  # 排行榜，直接发到群里
```

注意：远程联机时"谁看谁回避"的热座提示不再适用，私密性完全依靠按 `player_id` 定向私聊保证——这与 jubensha-dm「绝对不在群聊泄露任何私密信息」的铁律一致。
