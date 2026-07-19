# 剧本 JSON 格式规范

本文面向**剧本作者**，逐字段说明 `script.json` 的写法。引擎在加载剧本时会做完整校验（见 `engine/loader.py`），任何不符合规范的字段都会以中文报错并指明位置。

配套机器可读 Schema：[schema/script.schema.json](../schema/script.schema.json)（JSON Schema draft 2020-12，可供编辑器自动补全用；引擎本身不依赖第三方 jsonschema 库）。

一个剧本 = 一个目录：

```
stories/my-story/
├── script.json   # 必需，全部剧情数据
└── README.md     # 必需，剧本简介（无剧透）+ 主持提示（标注剧透警告）
```

## 顶层结构

```json
{
  "meta": { ... },
  "victim": { ... },
  "characters": [ ... ],
  "locations": [ ... ],
  "clues": [ ... ],
  "timeline": [ ... ],
  "rules": { ... },
  "truth": { ... }
}
```

## meta —— 元信息

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | string | 剧本唯一标识，建议英文小写加连字符，如 `wusuo-shanzhuang` |
| `title` | string | 剧本名 |
| `author` | string | 作者署名 |
| `version` | string | 版本号，如 `1.0.0` |
| `players` | object | `{ "min": 5, "max": 5 }`，1–20，`min <= max` |
| `duration_minutes` | int | 预计时长（分钟） |
| `difficulty` | string | 只能是 `简单` / `中等` / `困难` |
| `tags` | string[] | 标签，如 `["民国", "本格", "毒杀"]` |
| `description` | string | 一句话简介（无剧透） |
| `background` | string | 背景故事，markdown，开局时对所有玩家公开 |

## victim —— 死者

| 字段 | 类型 | 说明 |
|---|---|---|
| `name` | string | 死者姓名 |
| `description` | string | 死者公开信息（身份、死亡表象） |

## characters —— 角色（非空数组）

每名玩家扮演一个角色；角色数需在 `players.min ~ players.max` 范围内。

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | string | 角色唯一 id（全剧本内不重复），建议英文小写加连字符 |
| `name` | string | 角色姓名 |
| `age` | int | 年龄，1–120 |
| `gender` | string | 性别 |
| `public_intro` | string | 公开介绍，自我介绍阶段对所有人公开 |
| `private_script` | string | **私密剧本**，markdown，仅扮演者可见。建议包含：身世、与死者的关系、案发当晚时间线、秘密、目标、不能让别人知道的事、可以主动公开的信息 |
| `secrets` | string[] | 角色的秘密列表（主持人参考用） |
| `goals` | string[] | 角色的目标列表 |
| `is_murderer` | bool | 是否凶手。**全剧本必须有且仅有一个 `true`**，且必须与 `truth.murderer` 一致 |

未被玩家扮演的角色即为 NPC，由主持人（或 AI）按其 `private_script` 扮演。

## locations —— 可搜证地点（非空数组）

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | string | 地点唯一 id |
| `name` | string | 地点名（搜证命令可用 id 或名称） |
| `description` | string | 地点描述 |

## clues —— 线索（非空数组）

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | string | 线索唯一 id |
| `location` | string | 所在地点，必须是 `locations` 中存在的 id |
| `name` | string | 线索名 |
| `content` | string | 线索内容（玩家搜到后看到的文本） |
| `round_available` | int | 第几轮搜证起可被发现，**从 1 开始**，不能超过 `rules.search_rounds` |
| `is_key_evidence` | bool | 是否关键证据（组成定罪证据链的线索标 `true`） |
| `related_characters` | string[] | 相关角色 id 列表（可空），每个 id 必须存在 |

搜证规则：每次搜证消耗 1 行动点，从该地点「`round_available <= 当前轮次` 且全场尚未被发现」的线索中随机获得 1 条；没有可发现的线索则一无所获（行动点照样消耗）。

## timeline —— 时间线（非空数组）

| 字段 | 类型 | 说明 |
|---|---|---|
| `time` | string | 时间，如 `"21:05"` |
| `event` | string | 事件描述 |
| `public` | bool | 是否公开信息。`true` 的条目在开局时对所有人可见；`false` 的条目仅主持人可见（供复盘与 NPC 扮演参考） |
| `characters_involved` | string[] | 涉及的角色 id 列表（可空） |

注意：凶手作案的关键时间节点务必标 `public: false`，否则开局即剧透。

## rules —— 游戏规则

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `search_rounds` | int | 3 | 搜证轮数，1–10 |
| `searches_per_round` | int | 2 | 每名玩家每轮的行动点数，1–10 |
| `discussion_after_search` | bool | true | 每轮搜证后是否进入讨论阶段 |
| `vote_requires_method_and_motive` | bool | true | 投票是否必须同时给出作案手法与动机 |

`rules` 整个可省略，取默认值。

## truth —— 真相（绝密）

`truth` 只对引擎与主持人可见，**任何情况下都不能发给玩家**（见 skills/jubensha-dm 的铁律）。

| 字段 | 类型 | 说明 |
|---|---|---|
| `murderer` | string | 凶手角色 id，必须与标记 `is_murderer=true` 的角色一致 |
| `method` | string | 作案手法 |
| `motive` | string | 作案动机 |
| `full_story` | string | 完整复盘，markdown。建议 300 字以上：把所有人的秘密和行为串起来，并说明每个红鲱鱼为何不是凶手 |
| `key_evidence_chain` | string[] | 关键证据链，按推理顺序排列的 clue id 列表。每个 id 必须存在且对应线索标 `is_key_evidence=true` |

## 计分规则

复盘阶段对照 `truth` 为每名玩家计分：凶手猜对 +1，作案手法 +1，作案动机 +1，满分 3 分。手法与动机的比较忽略空白字符。

## 可选：剧本 BGM

在剧本目录放一首氛围音乐即可被引擎与 Web 自动识别：

```
stories/<你的剧本>/bgm.mp3
```

约定与建议：

- 文件名固定为 `bgm.mp3`，与 `script.json` 同目录；无需在 JSON 中声明。
- 建议 **20 秒左右可无缝循环**的氛围音（雨声、风声、低吟 drone 等），音量平缓、无人声歌词，避免干扰讨论。
- Web 房间服务器会自动暴露 `GET /api/stories/<剧本id>/bgm`，游戏页右上角出现 🎵 开关（玩家自行开关，默认音量 0.4，循环播放，浏览器要求用户点击后才会出声）。
- 没有 `bgm.mp3` 的剧本一切如常，只是不出现音乐开关。

## 常见校验错误速查

| 报错关键词 | 原因 |
|---|---|
| `缺少必填字段` | 字段缺失或拼写错误 |
| `必须是非空字符串 / 整数 / 布尔值` | 字段类型不对（注意 JSON 里布尔是 `true/false` 小写） |
| `在 locations 中不存在` | 线索的 `location` 指向了不存在的地点 id |
| `round_available=… 超过了 rules.search_rounds` | 该线索永远无法被搜到，请调小轮次或加大搜证轮数 |
| `必须有且仅有一名 is_murderer=true` | 凶手标记缺失或标了多个 |
| `两者必须一致` | `truth.murderer` 与 `is_murderer=true` 的角色不是同一人 |
| `未标记 is_key_evidence=true` | 证据链里的线索应当都是关键证据 |
