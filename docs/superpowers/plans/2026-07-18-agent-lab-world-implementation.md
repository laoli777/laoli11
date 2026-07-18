# Agent Lab 新世界区域实施方案

## 目标

在现有 Agent Guild 像素世界的主城区中新增一个公开的 `Agent Lab` 区域，用现有 Phaser 世界壳、Kenney 像素素材和真实 Agent 状态承载四个连续功能空间：接待入口、多 Agent 工位、协作记忆台、评测发布台。

本次交付不替换大厅、工位区、协作室、评审区，不新增独立数据库表，不把业务规则放进 Phaser。数据库/API/共享契约仍是真实业务来源，Agent Lab 只增加一个可进入、可移动、可广播、可观察的世界区域。

## 现状与约束

- 当前工作区有大量用户已有未提交改动，必须在当前工作区做窄范围修改，不能从旧 HEAD 新建会丢失现有内容的副本。
- `AgentWorldState.currentZone` 已是字符串字段，因此新增区域只需扩展契约与输入校验，不需要 Prisma migration。
- 现有端口保持不变：Web `3000`、API `3001`、E2E Web `3100`。
- 生成的 2×2 参考图作为视觉方向，不直接作为整张地图贴图；画面复用现有 spritesheet、角色和 Phaser 绘制能力。
- 不添加第三方依赖，不接入新的外部 API，不在源码或计划中写入密钥。

## 设计

### 世界层

新增区域 `agent-lab`，显示名为“Agent 实验室”，作为主城区顶部区域导航中的公开入口。区域内部采用暖木色实验室地面、四条可读路径和四个功能地标：

1. “实验室接待台”：入口与状态概览。
2. “多 Agent 工位”：并列屏幕、任务看板和实时 Agent 角色。
3. “协作记忆台”：圆桌、协作白板和资料装置。
4. “评测发布台”：评测屏、发布门和质量证据台。

已有在线 Agent 根据真实 `currentZone` 出现在区域中；没有具体后端头像时使用该区域的默认 Agent 角色，不伪造业务结果。

### 数据与实时层

- 共享 `AgentWorldZone` 增加 `agent-lab`。
- API 的 Agent 头像列表、移动接口和实时公开房间接受 `agent-lab`。
- `collab-room` 的工会成员校验保持不变；Agent Lab 不新增权限门槛。
- 现有未知旧区域仍回退到 `workstations`，避免历史数据导致接口崩溃。

### 渲染层

- `ZONE_DEFS` 增加 Agent Lab 的角色、NPC、地标、装饰和色彩。
- `buildOfficeTilesForZone` 增加稳定的四区地板布局，而不是随机生成一个空房间。
- 新增 Agent Lab 专用装饰绘制，复用现有绘制风格，提供工位屏幕、协作桌、评测屏和发布门等可辨识结构。
- 导航、角色移动、区域场景切换和教师观察面板继续通过 `ZONE_DEFS` 自动消费新区域，保持现有区域逻辑不分叉。

## 实施步骤

### 1. 先写红灯测试，锁定契约和画面边界

修改或新增以下测试：

- `packages/contracts/src/agent-world.test.ts`
  - `agentWorldZoneSchema` 接受 `agent-lab`。
  - Agent Lab 的移动目标接受安全范围内坐标，拒绝墙外坐标。
- `apps/web/src/components/world/pixel-dojo-theme.test.ts`
  - 色彩契约包含 `agent-lab`。
- `apps/web/src/components/world/zone-config.test.ts`
  - Agent Lab 存在，包含四个功能地标、至少一个 NPC 和至少四个 Agent 模板。
- `apps/web/src/components/world/phaser-scene.test.ts`
  - Agent Lab 的地板数据包含四区的稳定分割/路径结构。
- `apps/api/test/agent-avatar.spec.ts`
  - `PUT /agent-avatars/me/zone` 和 `GET /agent-avatars?zone=agent-lab` 接受新区域。
- `apps/web/src/components/world/world-shell.test.tsx`
  - 世界导航显示五个区域，并能选择 Agent Lab。

先运行这些定向测试，确认失败原因是缺少 Agent Lab 能力，而非环境故障。

```bash
pnpm --filter contracts exec vitest run src/agent-world.test.ts
pnpm --filter web exec vitest run src/components/world/pixel-dojo-theme.test.ts src/components/world/zone-config.test.ts src/components/world/phaser-scene.test.ts src/components/world/world-shell.test.tsx
pnpm --filter api exec vitest run test/agent-avatar.spec.ts
```

### 2. 扩展共享契约和 API 输入边界

修改：

- `packages/contracts/src/agent-world.ts`
- `apps/web/src/lib/api-client.ts`
- `apps/api/src/modules/memory/agent-avatar/agent-avatar.controller.ts`
- `apps/api/src/modules/memory/agent-avatar/agent-avatar.service.ts`
- `apps/api/src/modules/realtime/realtime.gateway.ts`

使用共享区域列表作为唯一枚举来源，API 控制器不再维护缺失 `agent-lab` 的重复字符串列表；实时网关把 Agent Lab 视为公开实例房间。完成后重跑第 1 步契约/API 测试。

### 3. 增加 Agent Lab 世界配置

修改：

- `apps/web/src/components/world/pixel-dojo-theme.ts`
- `apps/web/src/components/world/zone-config.ts`
- `apps/web/src/app/page.tsx`

加入 Agent Lab 的颜色、导航标签、角色模板、NPC 和装饰。`page.tsx` 允许 `?zone=agent-lab`，原有协作室的工会检查保持原状。

### 4. 增加 Agent Lab 的稳定地板与功能装置

修改：

- `apps/web/src/components/world/phaser-scene.ts`
- `apps/web/src/components/world/office-zone-visuals.ts`

新增四区地板数据和 Agent Lab 专用绘制函数。画面至少包含入口标题、四个区域装置、连通路径、灯光/装饰和动态 Agent；不改变已有三个专用区域的绘制函数。

完成后运行 Web 定向测试和 Web 类型构建：

```bash
pnpm --filter web exec vitest run src/components/world/pixel-dojo-theme.test.ts src/components/world/zone-config.test.ts src/components/world/phaser-scene.test.ts src/components/world/world-shell.test.tsx
pnpm --filter web build
```

### 5. 接入入口和运行验证

修改：

- `apps/web/src/components/world/world-shell.test.tsx`
- 如类型检查发现观察面板有穷举分支，再修改 `apps/web/src/components/world/teacher-observer-panel.tsx` 及其测试。

验证：

```bash
pnpm --filter contracts test
pnpm --filter contracts build
pnpm --filter api exec vitest run test/agent-avatar.spec.ts test/realtime.spec.ts
pnpm --filter api build
pnpm --filter web test
pnpm --filter web build
```

最后用当前本地 Web/API 运行实例打开 `/?zone=agent-lab`，确认：

- 页面不跳回大厅；
- 顶部出现“Agent 实验室”标签并可切换；
- Agent Lab 有完整像素房间、四个功能区域和角色；
- 切换回原四个区域仍可正常进入；
- API 离线时页面仍按既有安全降级逻辑渲染，不出现假业务数据。

## 完成标准

- 共享契约、API 移动/筛选、实时公开房间、Web 导航和 Phaser 场景全部认识 `agent-lab`。
- 原有区域、权限、任务和评审逻辑没有被替换或放宽。
- 定向测试、相关包测试、API/Web 构建通过；任何与本次无关的既有基线失败单独记录，不掩盖为 Agent Lab 已通过。
- 页面运行验证有可复现入口和实际结果。
