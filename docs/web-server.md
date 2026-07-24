# Web 房间服务器

让玩家们用各自手机浏览器联机玩剧本杀。纯标准库实现（`http.server`），无任何第三方依赖。

## 快速开始

```bash
cd jubensha
python -m webserver --host 0.0.0.0 --port 8000
```

启动后控制台会打印：

```
  本机访问：  http://127.0.0.1:8000
  局域网访问：http://192.168.x.x:8000   ← 手机连同一 Wi-Fi 打开
```

**局域网玩法**：所有玩家的手机连同一个 Wi-Fi，浏览器打开控制台打印的局域网地址，输入昵称即可进入（新昵称自动注册）。也可以 `npm run dev -- --port 8000` 启动（参数会透传给 webserver）。

环境变量：`PORT` / `HOST` 可指定监听端口与地址（命令行参数优先）。

## 玩法流程

1. **登录**：输入昵称即进（自动注册/登录，token 存浏览器 localStorage，会话持久化在 `data/sessions.json`，服务器重启不掉线）。
2. **大厅**：查看战绩、创建房间（选剧本+分配模式）、输入房间码加入。
3. **房间**：房主口头分享 6 位房间码；全员准备后房主开始。
4. **游戏**：房主充当 DM 点"推进阶段"；玩家在搜证阶段点地点搜证、在讨论区聊天、投票阶段提交 {嫌疑人, 手法, 动机}。
5. **复盘**：所有人看到真相、投票明细、排行榜；战绩自动写入档案；房主可"再来一局"重置房间。

## API 一览

认证：除 `POST /api/auth` 外均需请求头 `Authorization: Bearer <token>`。错误统一返回 `{"error": "中文描述"}`。

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/auth` | {nickname} → 登录/自动注册，返回 {player_id, token, stats} |
| GET | `/api/me` | 我的账户与战绩 |
| GET | `/api/scripts` | 剧本列表（公开信息，不含真相） |
| POST | `/api/rooms` | {script_id, assignment_mode} → 创建房间（201） |
| GET | `/api/rooms` | waiting 状态的房间列表 |
| POST | `/api/rooms/{code}/join` | 加入房间（满员/已开始 409，重复加入幂等） |
| POST | `/api/rooms/{code}/leave` | 离开房间（房主走→最早入座者接任；人走空→销毁） |
| POST | `/api/rooms/{code}/ready` | {ready: bool} 准备/取消准备 |
| POST | `/api/rooms/{code}/character` | {character_id} 自选（choice）；加 {target_player_id} 为房主指派（host） |
| POST | `/api/rooms/{code}/kick` | {target_player_id} 房主踢人 |
| POST | `/api/rooms/{code}/start` | 房主开局（校验人数/准备/角色分配） |
| GET | `/api/rooms/{code}/state` | **按当前玩家裁剪**的房间状态（见下） |
| POST | `/api/rooms/{code}/advance` | 房主推进引擎阶段（房主即 DM） |
| POST | `/api/rooms/{code}/search` | {location_id} 搜证（仅 SEARCH 阶段，扣行动点） |
| POST | `/api/rooms/{code}/chat` | {message} 发言；state 带最近 50 条 |
| POST | `/api/rooms/{code}/vote` | {suspect, method, motive} 投票（仅 VOTE 阶段，suspect 支持 id 或姓名；阵营夜晚模式下为放逐投票，method/motive 可留空，目标须仍在场） |
| POST | `/api/rooms/{code}/exile` | 房主结算放逐投票（仅阵营夜晚模式；票权 vote_weight 生效，平票无人出局） |
| POST | `/api/rooms/{code}/night/action` | {scene_id, target?, choice?} 提交当前夜晚场景行动（仅当前场景行动者；出局/非行动者 403；返回的 message 可能含查验结果等**仅本人可见**的私密反馈） |
| POST | `/api/rooms/{code}/night/skip` | {scene_id} 放弃当前夜晚场景（同样仅限当前行动者） |
| POST | `/api/rooms/{code}/night/shoot` | {target} 被淘汰者发动「带走」技能（仅限 pending_shooter 本人） |
| GET | `/api/rooms/{code}/reveal` | 复盘（真相/得分/排行榜）；首次调用自动结算战绩 |
| POST | `/api/rooms/{code}/restart` | 房主在 finished 后重开房间 |
| GET | `/api/stories/{id}/bgm` | 剧本 BGM（`stories/{id}/bgm.mp3`，`audio/mpeg` 流式返回；**免认证**，登录页也可试听；无 BGM 返回 404） |

`GET /api/scripts` 的每个剧本摘要带 `"bgm": true/false`，房间 state 带 `script_id` 与 `bgm` 字段，前端据此决定是否显示音乐开关。BGM 播放遵循浏览器自动播放策略：必须由用户手势（点击 🎵 按钮）触发，不做自动播放；播放偏好按剧本记忆在浏览器 localStorage。

## 隐私设计

`GET /api/rooms/{code}/state` 是**按请求者裁剪**的视图，规则如下：

- 任何响应都不得包含 `truth` 字段、其他角色的 `private_script`/`secrets`/`goals`/`is_murderer`。所有角色序列化走 `_public_character`（id/姓名/年龄/性别/公开介绍）与 `_private_character`（仅本人）两个白名单函数，不存在"整个 dataclass 直接 dump"的路径。
- 游戏开始后：本人可见自己角色完整信息（含私密剧本）；他人角色只给公开卡。
- 线索：全场可见"谁在哪发现了什么"（列表），线索**内容**仅发现者本人可见。
- 投票：REVEAL 前 state 只返回投票进度（已投人数/总人数），不返回任何投票内容；本人的 `my_vote` 仅本人可见。复盘由 `reveal` 接口统一公布。
- 前端每 2 秒轮询 state；无变化时不重渲染，避免闪烁。

### 夜晚机制的隐私补充

- state 顶层带 `night_enabled` / `faction_mode`；配置 `night` 的剧本另有 `night` 视图：死讯/放逐公告（`report`）与当夜事件（`events`）为公开信息，全员可见；存活/出局状态（`seats[].alive`）全员可见。
- 当前场景只公开 `id/name/action`；`prompt` 与 `valid_targets` 只发给当前行动者本人，场景可行动名单从不下发。
- 阵营只告诉本人（`my_faction`）；同阵营队友名单（`faction_mates`）仅「集体行动阵营」（`actor_faction` 场景，如暗黑势力）成员可见；药水余量（`potions`）仅用药者本人可见；`vote_weight` 只给本人。
- 查验等私密反馈只在 `night/action` 的响应里返回给行动者本人，绝不进入 state；「带走」技能仅 `pending_shooter` 本人可调用 `night/shoot`。
- 夜晚流程沿用"房主即 DM"：所有场景行动完（或房主提前推进，未行动场景视为放弃）后由房主 advance 到天亮；放逐结算由房主调 `exile` 后再 advance。
- 复盘时 `reveal` 附带 `night`（获胜阵营、判定说明、全员阵营分布）。
- 只有事件没有场景的旧剧本：NIGHT 阶段自动结算，前端展示事件文本，房主直接推进。

## 安全提示

- **无 HTTPS、无 CSRF 防护、token 明文存储**——仅限可信局域网（家中 Wi-Fi、好友聚会）使用。
- 如需公网/内网穿透暴露，请自行在前面加反向代理（HTTPS + 鉴权），不要直接裸露本服务。
- `data/players.json` 与 `data/sessions.json` 含账户与会话数据，已加入 `.gitignore`，请勿提交或外传。
