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
  "truth": { ... },
  "night": { ... }        // 可选：夜晚机制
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
| `faction` | string | 可选。所属阵营 id，必须引用 `night.factions` 中定义的阵营（需配置 `night`） |
| `night_role` | string | 可选。夜晚身份，必须与 `night.scenes` 中某个场景的 `actor_role` 对应（需配置 `night`） |
| `vote_weight` | number | 可选，默认 `1`。放逐投票的票权（如警长 `1.5`），必须大于 0 |
| `on_death` | string | 可选。被淘汰（夜晚遇害或被放逐）时触发的技能，目前仅支持 `"shoot"`（临死带走一名存活玩家，如猎人/狼王）。需配置 `night` |

未被玩家扮演的角色即为 NPC，由主持人（或 AI）按其 `private_script` 扮演。**NPC 不参与夜晚行动与阵营胜负判定**（视为背景板）。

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

## night —— 夜晚机制（整体可选）

配置 `night` 后，每轮讨论之后（**最后一轮除外**）会插入「夜晚」阶段：

```
LOBBY → INTRO → SELF_INTRO → (SEARCH → DISCUSS → NIGHT) × N → VOTE → REVEAL → END
```

不写 `night` 的剧本行为与旧版完全一致。`night` 的三个子字段都可省略，按需要组合：

- 只写 `events`：轻量夜晚——每夜触发一个随机事件（氛围/送线索/送行动点），无人死亡（适合传统推理本）。
- 写 `scenes` + `events`：有夜间行动（守护/查验/用药）但无阵营胜负。
- 写 `factions` + `scenes`（+ `events`）：完整阵营对抗（狼人杀式）——玩家会死亡，投票变为放逐投票，按阵营判定胜负。

```json
"night": {
  "factions": {
    "kingdom": { "name": "王国阵营", "win": "eliminate:dark" },
    "dark":    { "name": "暗黑势力", "win": "massacre" },
    "neutral": { "name": "中立",     "win": "survive" }
  },
  "scenes": [
    { "id": "guard", "name": "守卫守护", "actor_role": "guard", "action": "protect",
      "params": { "no_consecutive_same_target": true }, "prompt": "请选择今晚要守护的人" },
    { "id": "seer", "name": "预言家查验", "actor_role": "seer", "action": "inspect" },
    { "id": "witch", "name": "女巫用药", "actor_role": "witch", "action": "potion",
      "params": { "antidote": 1, "poison": 1 } },
    { "id": "wolves", "name": "狼人行动", "actor_faction": "dark", "action": "kill" }
  ],
  "events": [
    { "id": "magic-class", "name": "魔法课事件", "weight": 2,
      "description": "……", "effect": { "type": "extra_search", "count": 1, "target": "all" } },
    { "id": "flying-class", "name": "飞行课事件", "weight": 1,
      "description": "……", "effect": { "type": "block_scene", "scene": "seer" } }
  ]
}
```

### night.factions —— 阵营（对象，键为阵营 id）

| 字段 | 类型 | 说明 |
|---|---|---|
| `name` | string | 阵营显示名 |
| `win` | string | 胜利条件：`"eliminate:<阵营id>"`（对方阵营玩家全员出局即胜）、`"massacre"`（屠边：对方存活玩家数 ≤ 己方即胜，见下）、`"survive"`（游戏结束时仍存活即胜，可与其他阵营并列获胜） |

胜负判定规则（写死的引擎规则，剧本作者只需选择条件）：

- 计数只看**玩家扮演的角色**，NPC 一律视为背景板，不参与夜晚行动与胜负计数。
- `eliminate:X`：X 阵营开局时至少有一名玩家，且当前全部出局 → 本阵营立即获胜。
- `massacre`（屠边）：本方有存活玩家，且「对方存活人数 ≤ 己方存活人数」→ 本阵营立即获胜。此处"对方" = 非本阵营、且非 `survive` 中立阵营的存活玩家。
- 夜晚结算、带走技能、放逐结算后都会立即检查胜负；一旦有阵营获胜，游戏直接进入复盘。
- 若最后一轮放逐投票后仍无阵营达成条件（期限已到）：先按 massacre 规则再判一次；仍无人达成，则 `eliminate` 方（防守方）获胜——他们成功守到了最后。
- `survive` 阵营不触发游戏结束；游戏以任何方式结束时，其仍有存活玩家即并列获胜。

配置了 `factions` 的剧本（**阵营模式**）还有以下规则变化：

- 玩家可因夜晚行动或放逐而出局（`alive=false`），出局者不能搜证、不能投票。
- VOTE 阶段变为**放逐投票**：目标是仍在场的玩家，得票最高者出局（票权见角色的 `vote_weight`）；**平票则无人出局**；未投票视为弃权。放逐投票自动豁免 `vote_requires_method_and_motive`（手法/动机可留空，仅用于计分）。
- 复盘以**阵营胜负为主、指凶计分为辅**：REVEAL 公布获胜阵营、胜负理由与全员阵营分布，同时保留原有的 3 分指凶计分。

### night.scenes —— 夜晚场景（数组，夜晚按顺序逐个进行）

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | string | 场景唯一 id |
| `name` | string | 场景显示名 |
| `action` | string | 行动类型：`protect` / `inspect` / `potion` / `kill` |
| `actor_role` | string | 二选一。由声明了对应 `night_role` 的角色扮演者行动（protect/inspect/potion 必须用它） |
| `actor_faction` | string | 二选一。由该阵营的任一存活成员行动（kill 必须用它），必须引用 `night.factions` |
| `prompt` | string | 可选。行动提示语 |
| `params` | object | 可选。行动参数（见下） |

内置行动类型：

| action | 目标 | params | 结算 |
|---|---|---|---|
| `protect` | 一名存活玩家（默认不能守自己，`"no_self": false` 可放开） | `no_consecutive_same_target`（bool，不能连续两晚守同一人）、`no_self`（bool，默认 true） | 当夜被守护者不受 kill 影响 |
| `inspect` | 一名其他存活玩家 | 无 | 私密告知行动者目标的阵营（只有本人能看到） |
| `potion` | 解药无需目标；毒药需指定一名其他存活玩家 | `antidote`（解药份数）、`poison`（毒药份数），均为整局总量 | 解药：当夜若有人被 kill 则救回（声明即消耗）；毒药：目标当夜死亡。一次行动可用 `antidote`/`poison`/`both`/`none` |
| `kill` | 一名非本阵营的存活玩家 | 无 | 目标当夜死亡（先被 protect 挡、再被 antidote 救） |

夜晚结算顺序（统一在天亮时结算）：**守护抵挡 → 解药救人 → 其余 kill/poison 目标死亡 → 公布死讯（"昨晚 X 死亡"或"平安夜"）→ 死亡者触发 `on_death`（"shoot"：由该玩家指定带走一名存活玩家，可连锁）→ 检查阵营胜负**。

每个 `actor_role` 必须至少有一名角色声明对应的 `night_role`；每个阵营必须至少有一名角色；`potion` 场景全剧本最多一个。行动者已死亡或场景被事件封锁时，该场景自动跳过。

### night.events —— 夜晚随机事件（数组）

每夜开始时按 `weight` 加权随机触发一个（`trigger` 为 `"night"` 且 `weight > 0` 的事件参与抽取）。

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `id` | string | 必填 | 事件唯一 id |
| `name` | string | 必填 | 事件显示名 |
| `weight` | int | 1 | 抽取权重，0 表示不会被抽到 |
| `description` | string | `""` | 事件描述（触发时对全员公布） |
| `trigger` | string | `"night"` | 触发时机：`"night"`（每夜开始时抽取）/ `"none"`（不自动触发，备用） |
| `effect` | object | `{"type":"nothing"}` | 事件效果（见下） |

内置 effect 类型：

| effect.type | 参数 | 效果 |
|---|---|---|
| `extra_search` | `count`（默认 1）、`target`（`"all"` 全员 / `"random"` 随机一名存活玩家，默认 all） | 次日搜证额外 +N 行动点 |
| `block_scene` | `scene`（必须是 scenes 中的场景 id） | 当夜该场景失效（自动跳过） |
| `reveal_clue` | 无 | 随机公开一条全场尚未发现的线索（不再能被搜到） |
| `nothing` | 无 | 纯氛围，无效果 |

effect 是开放结构，未来可扩展新类型；未知类型会在加载时直接报错。

## 计分规则

复盘阶段对照 `truth` 为每名玩家计分：凶手猜对 +1，作案手法 +1，作案动机 +1，满分 3 分。手法与动机的比较忽略空白字符。阵营模式（配置了 `night.factions`）下保留该计分，但以**阵营胜负为主、指凶计分为辅**，复盘会同时公布获胜阵营与全员阵营分布。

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
| `在 night.factions 中不存在` | 角色的 `faction` 或场景的 `actor_faction` 指向了未定义的阵营 id |
| `没有对应的夜晚场景` | 角色的 `night_role` 在 `night.scenes` 中没有匹配的 `actor_role` |
| `actor_role 与 actor_faction 中二选一` | 夜晚场景的行动者必须且只能指定一种 |
| `eliminate: 后必须是 night.factions 中的阵营 id` | 阵营 `win` 的消灭目标写错了阵营 id |
| `effect.type … 不支持` | 夜晚事件的 effect 类型拼写错误（extra_search/block_scene/reveal_clue/nothing） |
