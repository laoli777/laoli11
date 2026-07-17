# Pixel Dojo Four-Zone Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task with review checkpoints.

**Goal:** 将现有 Phaser 四区域世界改造成统一的“静心代码道场”像素视觉，同时保持现有课堂、Agent、聊天、求助、提交和评审行为不变。

**Architecture:** 在现有 `WorldShell` + `phaser-scene` + `office-zone-visuals` 边界内增加可复用的视觉 token 和日式道场绘制 helper。`ZONE_DEFS` 的四个稳定 ID、API 读模型和角色交互不变；先完成大厅垂直切片，再以相同 token 扩展工位区、协作室和评审区。

**Tech Stack:** Next.js/React, Phaser 3 Graphics/Tilemap, TypeScript, Vitest, Playwright, pnpm workspace。

## Global Constraints

- 保留 `lobby`、`workstations`、`collab-room`、`review-station` 四个稳定 Zone ID。
- Phaser 只负责场景表现、角色、路径和交互热点；课程、课堂、聊天、求助、提交、评审和权限仍由 API/数据库作为唯一真相。
- 生成式概念图仅作为美术方向参考，不能直接作为生产底图；生产实现必须拆成可复用绘制 helper、tile、装饰和碰撞/导航边界。
- 不改变后端接口、Agent `studentId` 映射、课堂状态机或区域切换行为。
- 每个可点击像素角色/区域必须继续有 DOM 可访问名称和状态描述。
- 每个任务完成后独立运行定向测试，再提交小步 commit。

---

### Task 1: 建立道场视觉 token 与可测试契约

**Files:**
- Create: `apps/web/src/components/world/pixel-dojo-theme.ts`
- Test: `apps/web/src/components/world/pixel-dojo-theme.test.ts`
- Modify: `apps/web/src/components/world/zone-config.test.ts`

**Interfaces:**
- Produces `PIXEL_DOJO_PALETTE`, `PIXEL_DOJO_ZONE_ACCENTS` and `PixelDojoZoneAccent` for drawing helpers and tests.

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from "vitest";
import { PIXEL_DOJO_PALETTE, PIXEL_DOJO_ZONE_ACCENTS } from "./pixel-dojo-theme";

describe("pixel dojo theme", () => {
  it("defines the production palette", () => {
    expect(PIXEL_DOJO_PALETTE).toMatchObject({
      cedar: expect.any(Number),
      bamboo: expect.any(Number),
      moss: expect.any(Number),
      parchment: expect.any(Number),
      indigoShadow: expect.any(Number),
      vermilion: expect.any(Number),
    });
  });

  it("has one accent contract for every stable zone id", () => {
    expect(Object.keys(PIXEL_DOJO_ZONE_ACCENTS).sort()).toEqual([
      "collab-room",
      "lobby",
      "review-station",
      "workstations",
    ]);
  });
});
```

- [ ] **Step 2: Run the focused test and verify it fails**

Run: `pnpm --filter web exec vitest run src/components/world/pixel-dojo-theme.test.ts`

Expected: FAIL because `pixel-dojo-theme.ts` does not exist.

- [ ] **Step 3: Implement the minimal token module**

```ts
export const PIXEL_DOJO_PALETTE = {
  cedar: 0x7c4a2d,
  cedarDark: 0x3b2417,
  bamboo: 0x5f7f3a,
  moss: 0x6b7f45,
  parchment: 0xe8d8b8,
  stone: 0x8d8a7b,
  indigoShadow: 0x1f2a44,
  vermilion: 0xc95c3d,
  lantern: 0xf2c46d,
  water: 0x3e8192,
} as const;

export const PIXEL_DOJO_ZONE_ACCENTS = {
  lobby: { accent: PIXEL_DOJO_PALETTE.vermilion, floor: PIXEL_DOJO_PALETTE.stone },
  workstations: { accent: PIXEL_DOJO_PALETTE.water, floor: PIXEL_DOJO_PALETTE.cedar },
  "collab-room": { accent: PIXEL_DOJO_PALETTE.moss, floor: PIXEL_DOJO_PALETTE.cedar },
  "review-station": { accent: PIXEL_DOJO_PALETTE.lantern, floor: PIXEL_DOJO_PALETTE.parchment },
} as const;

export type PixelDojoZoneAccent = (typeof PIXEL_DOJO_ZONE_ACCENTS)[keyof typeof PIXEL_DOJO_ZONE_ACCENTS];
```

- [ ] **Step 4: Run the focused tests and typecheck**

Run: `pnpm --filter web exec vitest run src/components/world/pixel-dojo-theme.test.ts src/components/world/zone-config.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/world/pixel-dojo-theme.ts apps/web/src/components/world/pixel-dojo-theme.test.ts apps/web/src/components/world/zone-config.test.ts
git commit -m "feat: define pixel dojo visual tokens"
```

### Task 2: 将大厅替换为道场垂直切片

**Files:**
- Modify: `apps/web/src/components/world/office-zone-visuals.ts`
- Test: `apps/web/src/components/world/office-zone-visuals.test.ts`
- Modify: `apps/web/src/components/world/phaser-scene.ts`

**Interfaces:**
- Consumes `PIXEL_DOJO_PALETTE` from Task 1.
- Produces the same `drawDedicatedOfficeZone(scene, zoneId, vw, vh): boolean` contract.

- [ ] **Step 1: Add failing contract tests for lobby motifs**

Add pure helper exports for testability:

```ts
export const PIXEL_DOJO_LOBBY_MOTIFS = [
  "cedar-welcome-desk",
  "shoji-backdrop",
  "bamboo-garden",
  "stone-lantern",
  "raked-gravel-path",
] as const;
```

Test:

```ts
it("declares the lobby motifs required by the pixel dojo design", () => {
  expect(PIXEL_DOJO_LOBBY_MOTIFS).toEqual([
    "cedar-welcome-desk",
    "shoji-backdrop",
    "bamboo-garden",
    "stone-lantern",
    "raked-gravel-path",
  ]);
});
```

- [ ] **Step 2: Run the focused test and verify it fails**

Run: `pnpm --filter web exec vitest run src/components/world/office-zone-visuals.test.ts -t "lobby motifs"`

Expected: FAIL because the motif contract is missing.

- [ ] **Step 3: Implement the lobby drawing helpers**

Keep the existing export and replace only the lobby branch with small helpers whose inputs are scaled coordinates:

```ts
function drawDojoRoomShell(scene: Scene, sx: number, sy: number, floor: number, trim: number) { /* cedar walls + tatami/stone floor */ }
function drawBambooGarden(scene: Scene, parent: Container, x: number, y: number, scale: number) { /* bamboo + moss */ }
function drawStoneLantern(scene: Scene, parent: Container, x: number, y: number) { /* vermilion paper light */ }
function drawRakedPath(scene: Scene, parent: Container, points: readonly { x: number; y: number }[]) { /* stone stepping path */ }
function drawDojoLobby(scene: Scene, sx: number, sy: number) { /* compose motifs and existing NPC anchors */ }
```

Use `PIXEL_DOJO_PALETTE` for every fill/stroke; do not introduce hard-coded office gray/blue colors in the new lobby branch. Keep the existing `receptionist`, `manager`, landmark anchors, scene dimensions, and interaction hotspot coordinates.

- [ ] **Step 4: Route the lobby through the new branch**

In `drawDedicatedOfficeZone`, map `lobby` to `drawDojoLobby`; leave other zones on the existing renderer until their tasks are complete. Do not change `ZONE_SCENE_KEYS` or scene registration.

- [ ] **Step 5: Run visual helper and world tests**

Run: `pnpm --filter web exec vitest run src/components/world/office-zone-visuals.test.ts src/components/world/phaser-scene.test.ts src/components/world/world-shell.test.tsx`

Expected: PASS; no zone IDs, scene keys, or movement assertions change.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/components/world/office-zone-visuals.ts apps/web/src/components/world/office-zone-visuals.test.ts apps/web/src/components/world/phaser-scene.ts
git commit -m "feat: add pixel dojo lobby scene"
```

### Task 3: 扩展工位区与 Agent 视觉

**Files:**
- Modify: `apps/web/src/components/world/office-zone-visuals.ts`
- Modify: `apps/web/src/components/world/phaser-scene.ts`
- Modify: `apps/web/src/components/world/zone-config.ts`
- Test: `apps/web/src/components/world/workstation-visuals.test.ts`
- Test: `apps/web/src/components/world/workstations-characters.test.ts`

**Interfaces:**
- Consumes the Task 1 palette and Task 2 motif helpers.
- Preserves each Agent's `id`, `studentId`, `statusIcon`, route and `roleBehavior`.

- [ ] **Step 1: Write failing workstation assertions**

Add a pure layout description:

```ts
export const PIXEL_DOJO_WORKSTATION_LAYOUT = {
  deskCount: 6,
  divider: "bamboo",
  monitorGlow: "low-contrast-blue-green",
  floor: "cedar",
} as const;
```

Test that the generated workstation visual keeps six anchors and that every configured Agent remains addressable by ID.

- [ ] **Step 2: Run focused tests and verify the new assertions fail**

Run: `pnpm --filter web exec vitest run src/components/world/workstation-visuals.test.ts src/components/world/workstations-characters.test.ts`

Expected: FAIL on the missing dojo layout contract or the existing office visual values.

- [ ] **Step 3: Replace office desk/reception motifs with dojo motifs**

Update workstation drawing to use low cedar desks, bamboo dividers and low-contrast monitor glow. Keep the existing route graph and runtime state updates untouched. Update generated Agent/NPC textures only for palette/clothing accents; do not alter the status aura/icon semantics.

- [ ] **Step 4: Run workstation and path tests**

Run: `pnpm --filter web exec vitest run src/components/world/workstation-visuals.test.ts src/components/world/workstations-characters.test.ts src/components/world/workstation-pathfinding.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/world/office-zone-visuals.ts apps/web/src/components/world/phaser-scene.ts apps/web/src/components/world/zone-config.ts apps/web/src/components/world/workstation-visuals.test.ts apps/web/src/components/world/workstations-characters.test.ts
git commit -m "feat: restyle agent workstations as dojo desks"
```

### Task 4: 扩展协作室与评审区

**Files:**
- Modify: `apps/web/src/components/world/office-zone-visuals.ts`
- Modify: `apps/web/src/components/world/phaser-scene.ts`
- Test: `apps/web/src/components/world/collab-room-layout.test.ts`
- Test: `apps/web/src/components/world/review-station-layout.test.ts`

**Interfaces:**
- Consumes the same palette, floor and lantern helpers.
- Preserves `collab-room` access grants, chat room IDs, review station anchors and teacher read-only behavior.

- [ ] **Step 1: Write failing layout contracts**

```ts
export const PIXEL_DOJO_COLLAB_LAYOUT = { center: "round-low-table", seats: "floor-cushions", edge: "koi-garden" } as const;
export const PIXEL_DOJO_REVIEW_LAYOUT = { floor: "raised-tatami", desk: "teacher-long-desk", wall: "submission-display", lighting: "symmetric-lanterns" } as const;
```

Add tests that assert the four required semantic anchors exist and that the existing zone-specific layout helpers still return the same clickable IDs.

- [ ] **Step 2: Run focused tests and verify failure**

Run: `pnpm --filter web exec vitest run src/components/world/collab-room-layout.test.ts src/components/world/review-station-layout.test.ts`

Expected: FAIL on missing dojo layout exports.

- [ ] **Step 3: Implement the new visual compositions**

Use `drawRoundDojoTable`, `drawKoiGarden`, `drawRaisedTatami`, `drawSubmissionDisplay` and `drawSymmetricLanterns`. Keep all existing room boundaries, route/door coordinates, authorization checks and teacher read-only DOM behavior.

- [ ] **Step 4: Run room and classroom regression tests**

Run: `pnpm --filter web exec vitest run src/components/world/collab-room-layout.test.ts src/components/world/review-station-layout.test.ts src/components/classroom/*.test.tsx src/components/chat/*.test.tsx src/components/teacher/review-queue.test.tsx`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/world/office-zone-visuals.ts apps/web/src/components/world/phaser-scene.ts apps/web/src/components/world/collab-room-layout.test.ts apps/web/src/components/world/review-station-layout.test.ts
git commit -m "feat: complete dojo collaboration and review zones"
```

### Task 5: 统一 HUD、可访问层和响应式边界

**Files:**
- Modify: `apps/web/src/components/world/world-shell.tsx`
- Modify: `apps/web/src/components/world/world-hud.ts`
- Test: `apps/web/src/components/world/world-shell.test.tsx`
- Create: `apps/web/src/components/world/world-hud.test.ts`

**Interfaces:**
- Keeps existing `aria-label`, `aria-controls`, `aria-selected`, `aria-live` semantics and all navigation URLs.
- Produces palette variables for zone tabs, focus rings, live status and low-contrast dojo controls.

- [ ] **Step 1: Add failing accessibility/style assertions**

Assert that every `ZONE_DEFS` zone renders a named tab, the active tab exposes `aria-selected="true"`, and the pixel canvas retains a descriptive `aria-label`.

- [ ] **Step 2: Run the focused tests and verify failure if any contract regresses**

Run: `pnpm --filter web exec vitest run src/components/world/world-shell.test.tsx src/components/world/world-hud.test.ts`

Expected: PASS on existing behavior; if the new dojo status copy or token wiring is absent, fail with the missing assertion.

- [ ] **Step 3: Apply dojo HUD tokens without changing behavior**

Replace office-blue inline accents with CSS variables derived from the dojo palette. Keep the world toolbar, zone tabs, quest log, guild/course/team links and logout behavior. Add a visible focus ring and a compact mobile overflow rule for zone tabs.

- [ ] **Step 4: Run web unit tests**

Run: `pnpm --filter web test`

Expected: PASS with only existing non-failing React `act(...)` warnings, if present.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/world/world-shell.tsx apps/web/src/components/world/world-hud.ts apps/web/src/components/world/world-shell.test.tsx apps/web/src/components/world/world-hud.test.ts
git commit -m "feat: align world hud with pixel dojo theme"
```

### Task 6: 完整验证与浏览器视觉验收

**Files:**
- Modify only if required by a failing assertion: `apps/web/tests/e2e/workstation-layering.spec.ts`, `apps/web/tests/e2e/smoke.spec.ts`
- Create: `docs/screenshots/pixel-dojo-four-zones/` rendered screenshots (ignored/generated artifacts only)

**Interfaces:**
- Validates the existing app routes and browser startup; no new API contract.

- [ ] **Step 1: Add an E2E smoke assertion for all four zone labels**

```ts
await expect(page.getByRole("tab", { name: /工作室大厅/ })).toBeVisible();
await expect(page.getByRole("tab", { name: /工位区/ })).toBeVisible();
await expect(page.getByRole("tab", { name: /协作室/ })).toBeVisible();
await expect(page.getByRole("tab", { name: /评审区/ })).toBeVisible();
```

- [ ] **Step 2: Run the E2E suite**

Run: `pnpm test:e2e`

Expected: classroom flow, smoke and workstation layering pass on the isolated E2E API/Web ports.

- [ ] **Step 3: Run complete unit tests and ordered build**

Run: `pnpm test`

Expected: API 129 tests, Web 151 tests, Contracts 11 tests and Agent Connector 5 tests pass, subject only to existing non-failing warnings.

Run: `pnpm build`

Expected: agent-connector, contracts, API and Web builds pass with workspace concurrency 1.

- [ ] **Step 4: Run static checks**

Run: `git diff --check`

Expected: no whitespace errors.

- [ ] **Step 5: Render and inspect all four zones**

Use the existing screenshot/browser workflow to capture lobby, workstations, collab-room and review-station at desktop and narrow viewport widths. Confirm: cedar/竹/和纸 palette is consistent; no route or character overlaps; all focusable controls remain visible; scene does not horizontally overflow.

- [ ] **Step 6: Commit the completed implementation**

```bash
git add apps/web/src/components/world apps/web/tests/e2e docs/screenshots/pixel-dojo-four-zones
git commit -m "feat: ship pixel dojo four-zone world"
```
