# 🎭 jubensha

**基于 Hermes Agent 的开源 AI 剧本杀引擎。**

jubensha 把一场剧本杀拆成三件事：剧本即数据（一个 JSON 文件）、规则即引擎（纯标准库 Python 状态机）、主持人即 AI（一个装进 Hermes Agent 的 Skill）。你可以单机在终端里玩，也可以让 Hermes Agent 当主持人，带一群朋友联机玩。

## 特性

- **剧本即 JSON**——剧本只是一个 `script.json` 数据文件，附带 JSON Schema 与手写校验器，报错信息全中文、指哪打哪，写作门槛极低。
- **引擎驱动阶段流转**——`LOBBY → INTRO → SELF_INTRO → (SEARCH → DISCUSS) × N → VOTE → REVEAL → END` 状态机、搜证行动点、轮次门控、投票计分全部由引擎裁决，任何人（包括 AI）都无法绕过规则。
- **剧本可自定义的夜晚机制**——剧本可通过可选的 `night` 字段声明阵营（eliminate/massacre/survive 三种胜利条件）、夜晚场景（守卫守护/预言家查验/女巫用药/狼人行动）与按权重建模的随机夜间事件（送行动点/封锁场景/公开线索/纯氛围）。阵营本流程变为 `(SEARCH → DISCUSS → NIGHT) × N`，投票变为带票权的放逐投票；传统推理本也可只配夜间事件做轻量夜晚，互不干扰。
- **Hermes 技能包让 AI 当主持人**——`skills/jubensha-dm` 是一个标准 Hermes Skill，复制到 `~/.hermes/skills/` 即可让 Hermes Agent 扮演主持人和 NPC。
- **玩家系统与房间大厅**——注册账户、战绩持久化（投凶正确率/综合正确率/最佳得分）、6 位房间码建房、三种角色分配模式（随机/自选/房主指派），本机热座（`python -m engine.lobby`）或 Hermes 联机都能用。
- **Web 房间服务器**——`python -m webserver` 一键启动，同一 Wi-Fi 下手机浏览器即开即玩：移动优先暗色界面、按玩家裁剪的隐私视图、房主兼任 DM 推进阶段、复盘自动结算战绩。
- **单人和多人联机都支持**——本地 CLI 支持人类轮流操作与 `--demo` 全自动演示；联机时由 Hermes 网关向各玩家私聊分发私密剧本。
- **社区可投稿剧本**——剧本与引擎解耦，照着格式规范写一个 JSON 就能投稿你的剧本。

## 快速开始

需要 Python 3.11+，无任何第三方依赖。

```bash
git clone <本仓库地址>
cd jubensha

# 自动演示模式：AI 占位玩家自动跑完一整局（seed 保证可复现）
python -m engine.cli stories/wusuo-shanzhuang/script.json --players 5 --demo --seed 42

# 交互模式：人类玩家轮流在同一终端操作
python -m engine.cli stories/wusuo-shanzhuang/script.json --players 5

# 大厅模式：注册账户、创建/加入房间、热座多人开局、自动结算战绩
python -m engine.lobby

# Web 联机模式：手机浏览器访问打印出的局域网地址
python -m webserver --host 0.0.0.0 --port 8000

# 运行测试
python -m unittest discover -s tests -v
```

## 项目结构

```
jubensha/
├── README.md
├── LICENSE                     # MIT
├── .gitignore                  # 忽略 data/ 与 __pycache__/
├── docs/
│   ├── script-format.md        # 剧本 JSON 格式规范（写给剧本作者）
│   ├── writing-guide.md        # 剧本创作指南
│   ├── hermes-integration.md   # 如何把 skill 装进 Hermes Agent
│   ├── player-system.md        # 玩家系统：账户/战绩/房间大厅
│   ├── art-direction.md        # 五剧本旧版三渲二美术规范
│   ├── high-quality-3d-anime-rendering-upgrade.md # 高品质 3D 动漫渲染升级规格
│   └── web-server.md           # Web 房间服务器：启动/API/隐私设计
├── schema/
│   └── script.schema.json      # JSON Schema (draft 2020-12)
├── engine/                     # 游戏引擎（纯标准库 Python 3.11+）
│   ├── __init__.py             # 导出 MurderMysteryEngine, load_script,
│   │                           # PlayerStore, PlayerAccount, RoomManager, Room
│   ├── models.py               # dataclass 数据模型
│   ├── loader.py               # 加载 + 手写校验（不依赖 jsonschema 库）
│   ├── engine.py               # 游戏引擎核心（状态机）
│   ├── cli.py                  # 命令行入口（交互 / --demo 演示）
│   ├── players.py              # 玩家账户与战绩持久化（data/players.json）
│   ├── room.py                 # 房间大厅（房间码/入座/分配/开局/结算）
│   └── lobby.py                # 大厅 CLI（本机热座）：python -m engine.lobby
├── webserver/                  # Web 房间服务器（纯标准库 http.server）
│   ├── __init__.py             # 导出 create_server / WebServer
│   ├── __main__.py             # python -m webserver --host 0.0.0.0 --port 8000
│   ├── server.py               # ThreadingHTTPServer + 路由 + JSON API
│   ├── sessions.py             # token 会话管理（data/sessions.json）
│   └── static/                 # 单页应用（移动优先暗色界面）
│       ├── index.html
│       ├── app.js
│       └── style.css
├── package.json                # npm run dev → python -m webserver
├── skills/
│   └── jubensha-dm/
│       └── SKILL.md            # Hermes Agent 主持人技能
├── stories/
│   ├── wusuo-shanzhuang/       # 《雾锁山庄》（5 人本 · 中等）
│   ├── qingyunmen-duanjian/    # 《青云门·断剑》（4 人本 · 简单）
│   ├── wuye-zhibojian/         # 《午夜直播间》（5 人本 · 中等）
│   ├── xinyue-lieche/          # 《新月号列车》（6 人本 · 困难）
│   └── xinghui-xuegong/        # 《星辉学宫：曜晶失窃案》（15 人推理本 · 困难）
└── tests/
    ├── test_engine.py          # 引擎与剧本测试（标准库 unittest）
    ├── test_night_mode.py      # 夜晚机制测试（阵营/场景/事件/放逐/胜负）
    ├── test_player_system.py   # 玩家系统测试
    ├── test_webserver.py       # Web 服务器测试（http.client）
    └── test_all_stories.py     # 剧本库全量校验（每个剧本自动跑完一局）
```

## 剧本库

仓库自带五个原创剧本，人数、风格、难度成梯度，全部经过引擎自动化整局验证：

| 剧本 | 人数 | 难度 | 时长 | 一句话简介（无剧透） |
|---|---|---|---|---|
| 《青云门·断剑》 | 4 | 简单 | 约 90 分钟 | 掌门死于闭关静室，佩剑穿心，是走火入魔自裁，还是二十年旧怨清算？ |
| 《雾锁山庄》 | 5 | 中等 | 约 120 分钟 | 民国风山庄主人深夜"病逝"，一杯安神药酒暗藏杀机。 |
| 《午夜直播间》 | 5 | 中等 | 约 100 分钟 | 顶流女主播在百万观众面前倒下，现代职场的爱恨与算计。 |
| 《新月号列车》 | 6 | 困难 | 约 150 分钟 | 豪华列车密室杀人：门自内反锁，凶手如何凭空消失？ |
| 《星辉学宫：曜晶失窃案》 | 15 | 困难 | 约 150 分钟 | 曜晶从观星塔密室失窃；众人须沿忘忧散、伪造巡令与藏书阁密道还原真相。 |

每个剧本目录下都有无剧透的 `README.md` 和带剧透警告的主持提示。所有剧本都配置了贴合自身场景的夜晚（阵营本为完整狼人杀流程，推理本为轻量夜间事件）；前四个剧本附带 AI 生成的氛围 BGM（约 22 秒无缝循环），Web 游戏页右上角有 🎵 开关。

五个剧本的 3D 客户端目标已升级为介于三渲二与写实 PBR 之间的高品质动漫渲染：动态主光、体积雾、AO、法线/粗糙度材质、景深与跑图镜头反馈。完整 Unity/Unreal 参数、五场景落地步骤、跑图测试和验收指标见 [高品质 3D 动漫渲染升级规格](docs/high-quality-3d-anime-rendering-upgrade.md)。[旧版三渲二美术规范](docs/art-direction.md) 与 [旧场景制作规格](docs/3d-scene-production-guide.md) 仅保留剧本、空间、资产和交互数据参考；其纯色块与常驻发光轮廓要求不再作为最终渲染标准。当前 Web 版仍是 2D 功能 DEMO，不能代表最终 3D 画质。

开发调试可在剧本选择页连续点击展示卡 5 次，或按 `Ctrl+Shift+D` / 反引号键打开场景直达面板；接入真实 Unity/Unreal 场景的方法见 [3D 场景调试直达入口](docs/debug-scene-entry.md)。

## 剧本格式简介

一个剧本就是一个 `script.json`：`meta`（元信息）、`victim`（死者）、`characters`（角色，含公开介绍与私密剧本）、`locations`（可搜证地点）、`clues`（线索，含出现轮次与是否关键证据）、`timeline`（时间线）、`rules`（搜证轮数等规则）、`truth`（真相，仅主持人可见）、`night`（可选：夜晚机制——阵营/夜晚场景/随机事件）。

完整字段说明见 [docs/script-format.md](docs/script-format.md)；机器可读的 Schema 见 [schema/script.schema.json](schema/script.schema.json)；想写自己的剧本，先读 [docs/writing-guide.md](docs/writing-guide.md)。

## 把 AI 主持人装进 Hermes Agent

```bash
cp -r skills/jubensha-dm ~/.hermes/skills/
```

详见 [docs/hermes-integration.md](docs/hermes-integration.md)。

## 玩家系统

注册账户、战绩（投凶正确率、综合正确率、单局最佳）持久化到 `data/players.json`；房间大厅支持 6 位房间码、三种角色分配模式与赛后自动结算。详见 [docs/player-system.md](docs/player-system.md)。

## Web 联机

`python -m webserver` 启动后，同一 Wi-Fi 下的手机浏览器打开控制台打印的局域网地址即可游玩，无需安装任何东西。API 与隐私设计详见 [docs/web-server.md](docs/web-server.md)。

## 路线图

- [x] Web UI（可视化搜证与讨论界面）
- [ ] 更多剧本（欢迎投稿，见贡献指南）
- [ ] 英文支持（引擎输出与文档 i18n）
- [ ] 剧本热更新与主持人自定义规则

## 贡献指南

欢迎任何形式的贡献：

- **投稿剧本**：在 `stories/` 下新建目录，放入符合规范的 `script.json` 与无剧透的 `README.md`，确保 `python -m unittest discover -s tests -v` 通过（测试会自动校验示例剧本）。
- **改进引擎**：保持纯标准库依赖，新行为请配 unittest。
- **改进文档**：文档以中文为主，代码标识符用英文，文件一律 UTF-8 编码。

提交前请确认：测试全绿、`--demo` 模式能完整跑完一局。

## License

[MIT](LICENSE) © jubensha contributors
