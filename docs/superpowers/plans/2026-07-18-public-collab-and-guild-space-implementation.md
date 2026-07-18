# 公共协作区与公会专属空间 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为协作室增加不依赖公会的可搜索公共房间、10 人容量和满员自动分区，同时为每个公会提供不受 10 人限制的专属空间。

**Architecture:** 在现有 Prisma `Room` 上增加可见性、区域编号和容量字段，新增 `RoomMember` 保存公共区成员历史；`PublicRoomsService` 负责搜索、事务加入、离开和分区创建，`ChatService` 只负责把公共房间接入现有消息权限。Web 端新增公共交流页面和轻量客户端操作组件，像素世界只读取公共房间摘要，不计算成员或权限。

**Tech Stack:** NestJS 11、Prisma 6（SQLite 与 PostgreSQL schema）、Vitest、Next.js App Router、React、现有 `api-client`、Playwright。

## Global Constraints

- 公共交流区不要求加入公会。
- 公共交流区按世界区域独立编号，例如 `collab-room-001`，展示名为“协作室-001”。
- 每个公共交流区最多容纳 10 名活跃成员。
- 第 10 名成员成功加入后，系统立即创建该区域的下一个空公共区。
- 满员公共区不可再加入，但仍可查看公开房间信息和消息历史。
- 公会空间按公会成员数开放，不套用公共区 10 人上限。
- 不修改课堂任务、提交、评审、权限和现有四区域 ID 的业务规则。
- 所有公共房间成员、容量和权限以后端数据库为真相，Phaser 只展示摘要。
- 每个任务都遵循 TDD：先写失败测试、确认失败原因、写最小实现、确认通过后再重构和提交。

## 文件结构与职责

- `packages/contracts/src/public-rooms.ts`：公共房间 DTO/Zod 契约。
- `packages/contracts/src/public-rooms.test.ts`：公共房间契约测试。
- `packages/contracts/src/index.ts`：导出公共房间契约。
- `apps/api/prisma/schema.prisma`、`apps/api/prisma/postgresql/schema.prisma`：Room、RoomMember、Guild 关系和枚举。
- `apps/api/prisma/migrations/202607180001_public_collab_rooms/migration.sql`：SQLite 开发/测试迁移。
- `apps/api/prisma/seed.ts`：公共首区与种子公会专属空间。
- `apps/api/test/contracts/database-shape.spec.ts`：数据库形状断言。
- `apps/api/src/modules/rooms/public-rooms.service.ts`：公共区列表、搜索、事务加入、离开、详情和分区创建。
- `apps/api/src/modules/rooms/public-rooms.controller.ts`：`/rooms/public` HTTP 路由。
- `apps/api/src/modules/rooms/rooms.types.ts`：共享的当前用户、房间摘要和错误码类型。
- `apps/api/src/app.module.ts`：注册公共房间 controller/provider。
- `apps/api/test/public-rooms.spec.ts`：公共区 API、容量、并发和权限集成测试。
- `apps/api/src/modules/chat/chat.service.ts`：识别公共房间并复用消息详情/发送权限。
- `apps/api/test/chat-access.spec.ts`：公共房间消息读写回归。
- `apps/api/src/modules/guilds/guilds.service.ts`：创建公会时确保 `room-guild-{guildId}` 专属空间存在。
- `apps/api/test/guild-flow.spec.ts`：公会空间初始化和容量不受限测试。
- `apps/web/src/lib/api-client.ts`：公共房间类型和读写 API。
- `apps/web/src/lib/api-client.test.ts`：公共房间请求路径、headers、降级数据测试。
- `apps/web/src/components/chat/public-room-panel.tsx`：搜索、加入、离开、满员提示和公共区摘要。
- `apps/web/src/components/chat/public-room-panel.test.tsx`：公共区客户端交互测试。
- `apps/web/src/app/chat/public/page.tsx`：服务端读取公共区列表/详情并渲染公共交流页。
- `apps/web/src/app/chat/public/page.test.tsx`：公共交流页安全降级和真实数据渲染测试。
- `apps/web/src/app/page.tsx`：默认进入协作室不再依赖公会，预取公共区摘要。
- `apps/web/src/components/world/world-shell.tsx`：移除公会门槛，公共入口改为 `/chat/public`。
- `apps/web/src/components/world/world-shell.test.tsx`：未加入公会仍可进入协作室的回归测试。
- `apps/web/tests/e2e/public-collab-room.spec.ts`：编号搜索、加入、满员和公会入口烟雾流程。

---

### Task 1: 建立共享契约、Prisma 数据形状与种子房间

**Files:**
- Create: `packages/contracts/src/public-rooms.ts`
- Create: `packages/contracts/src/public-rooms.test.ts`
- Modify: `packages/contracts/src/index.ts`
- Modify: `apps/api/prisma/schema.prisma`
- Modify: `apps/api/prisma/postgresql/schema.prisma`
- Modify: `apps/api/test/contracts/database-shape.spec.ts`
- Modify: `apps/api/prisma/seed.ts`
- Create: `apps/api/prisma/migrations/202607180001_public_collab_rooms/migration.sql`

**Interfaces:**
- Produce `publicRoomZoneSchema`, `publicRoomSummarySchema`, `publicRoomMemberSchema` and inferred `PublicRoomSummary`/`PublicRoomMember` types.
- Prisma produces `RoomVisibility`, `RoomMemberStatus`, `RoomMember`, and `Room` fields `visibility`, `zone`, `roomNumber`, `capacity`, `guildId`.

- [ ] **Step 1: Write failing contract tests**

Add tests that parse a valid summary and reject a public room with `capacity !== 10` or an empty `zone`:

```ts
it("accepts a numbered ten-seat public room", () => {
  expect(publicRoomSummarySchema.parse({
    roomId: "collab-room-001",
    zone: "collab-room",
    roomNumber: 1,
    displayName: "协作室-001",
    memberCount: 7,
    capacity: 10,
    isFull: false,
    isMember: true,
    nextAvailableRoomId: "collab-room-002"
  }).capacity).toBe(10);
});

it("rejects a public room with a non-ten seat capacity", () => {
  expect(() => publicRoomSummarySchema.parse({
    roomId: "collab-room-001", zone: "collab-room", roomNumber: 1,
    displayName: "协作室-001", memberCount: 7, capacity: 12,
    isFull: false, isMember: false, nextAvailableRoomId: null
  })).toThrow();
});
```

Add database-shape assertions for `Room.visibility`, `Room.zone`, `Room.roomNumber`, `Room.capacity`, `Room.guildId`, `RoomMember`, and `Guild.room` in `apps/api/test/contracts/database-shape.spec.ts`.

- [ ] **Step 2: Run contract and database-shape tests to verify the expected red state**

Run:

```bash
pnpm --filter contracts exec vitest run src/public-rooms.test.ts
pnpm --filter api exec vitest run test/contracts/database-shape.spec.ts
```

Expected: contract import/schema failures and database-shape failures because the new schemas and models do not exist yet.

- [ ] **Step 3: Implement the shared contract and Prisma shape**

Define `PublicRoomSummary` with exactly the fields used above and export it from `packages/contracts/src/index.ts`.

Add these Prisma concepts to both datasource schemas:

```prisma
enum RoomVisibility {
  private
  public
  guild
}

enum RoomMemberStatus {
  active
  left
}

model RoomMember {
  id         String           @id @default(cuid())
  roomId     String
  userId     String
  status     RoomMemberStatus @default(active)
  joinedAt   DateTime         @default(now())
  leftAt     DateTime?
  lastSeenAt DateTime         @default(now())
  room       Room             @relation(fields: [roomId], references: [id], onDelete: Cascade)
  user       User             @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([roomId, userId])
  @@index([roomId, status, joinedAt])
  @@index([userId, status, lastSeenAt])
}
```

Extend `Room` with `visibility RoomVisibility @default(private)`, optional `zone`, `roomNumber`, `capacity`, `guildId`, `guild`, and `members`; add `@@unique([zone, roomNumber])` only if the Prisma provider accepts nullable compound uniqueness, otherwise enforce uniqueness with the migration index and service check. Add the reciprocal `room` relation to `Guild` and `roomMemberships` to `User`.

Add migration SQL for the enums/columns/table/indexes, preserving all existing personal rooms. Update `seedDatabase` to clear `roomMember` before `room`, create `collab-room-001` with `visibility: public`, `zone: "collab-room"`, `roomNumber: 1`, `capacity: 10`, and create `room-guild-guild-1` after the seed guild is inserted.

- [ ] **Step 4: Generate and validate Prisma clients**

Run:

```bash
pnpm --filter api exec prisma format --schema prisma/schema.prisma
pnpm --filter api exec prisma generate --schema prisma/schema.prisma
pnpm --filter api exec prisma generate --schema prisma/postgresql/schema.prisma
pnpm --filter api exec vitest run test/contracts/database-shape.spec.ts
pnpm --filter contracts exec vitest run src/public-rooms.test.ts
```

Expected: all new contract and database-shape tests pass.

- [ ] **Step 5: Commit the data foundation**

```bash
git add packages/contracts/src/public-rooms.ts packages/contracts/src/public-rooms.test.ts packages/contracts/src/index.ts apps/api/prisma/schema.prisma apps/api/prisma/postgresql/schema.prisma apps/api/prisma/seed.ts apps/api/prisma/migrations/202607180001_public_collab_rooms/migration.sql apps/api/test/contracts/database-shape.spec.ts
git commit -m "feat: add public collaboration room data model"
```

### Task 2: Implement public-room search, join, leave and capacity transactions

**Files:**
- Create: `apps/api/src/modules/rooms/rooms.types.ts`
- Create: `apps/api/src/modules/rooms/public-rooms.service.ts`
- Create: `apps/api/src/modules/rooms/public-rooms.controller.ts`
- Create: `apps/api/test/public-rooms.spec.ts`
- Modify: `apps/api/src/app.module.ts`

**Interfaces:**
- `PublicRoomsService.list(zone: string, query: string | undefined, user: CurrentUser): Promise<PublicRoomSummary[]>`
- `PublicRoomsService.join(roomId: string, user: CurrentUser): Promise<PublicRoomJoinResult>`
- `PublicRoomsService.leave(roomId: string, user: CurrentUser): Promise<PublicRoomSummary>`
- `PublicRoomsService.getDetail(roomId: string, user: CurrentUser): Promise<PublicRoomDetail>`
- `GET /rooms/public`, `GET /rooms/public/:roomId`, `POST /rooms/public/:roomId/join`, `POST /rooms/public/:roomId/leave`.

- [ ] **Step 1: Write failing API integration tests**

In `public-rooms.spec.ts`, prepare an isolated database and assert:

```ts
it("lets a student search and join a public room without a guild", async () => {
  const token = await loginAs("student-3");
  const list = await request(app.getHttpServer())
    .get("/rooms/public?zone=collab-room&query=001")
    .set("Authorization", `Bearer ${token}`);
  expect(list.status).toBe(200);
  expect(list.body[0]).toMatchObject({ roomId: "collab-room-001", capacity: 10, isMember: false });

  const join = await request(app.getHttpServer())
    .post("/rooms/public/collab-room-001/join")
    .set("Authorization", `Bearer ${token}`);
  expect(join.status).toBe(200);
  expect(join.body.room.memberCount).toBe(1);
});

it("rejects the eleventh active member and exposes the next room", async () => {
  await fillPublicRoomWithTenStudents();
  const response = await request(app.getHttpServer())
    .post("/rooms/public/collab-room-001/join")
    .set("Authorization", `Bearer ${tokenFor("student-11")}`);
  expect(response.status).toBe(409);
  expect(response.body.code).toBe("ROOM_FULL");
  expect(response.body.nextAvailableRoomId).toBe("collab-room-002");
});

it("creates collab-room-002 immediately after the tenth successful join", async () => {
  await fillPublicRoomWithNineStudents();
  await joinAs("student-10", "collab-room-001");
  const next = await prisma.room.findUnique({ where: { id: "collab-room-002" } });
  expect(next).toMatchObject({ zone: "collab-room", roomNumber: 2, capacity: 10 });
});
```

Also add tests for search by `001`/display name, idempotent rejoin, leave releasing a slot, one active public room per user, invalid room `404`, teacher/guest role rejection, and 20 concurrent join attempts resulting in exactly 10 active members.

- [ ] **Step 2: Run the targeted suite to verify the expected red state**

Run:

```bash
pnpm --filter api exec vitest run test/public-rooms.spec.ts
```

Expected: route-not-found or service/provider failures, not fixture failures.

- [ ] **Step 3: Implement the service and controller minimally**

`PublicRoomsService` must:

1. Normalize zone/query and format `roomNumber` with `padStart(3, "0")`.
2. Search only `visibility=public` rooms for the requested zone.
3. Count only `RoomMember.status=active`.
4. Return `nextAvailableRoomId` from the first non-full room, creating the next numbered room only after a successful join reaches 10.
5. In `join`, execute the user check, active-room check, capacity count, member upsert, and next-room creation in one `$transaction`.
6. Convert full-room attempts into `ConflictException` with `{ code: "ROOM_FULL", nextAvailableRoomId, nextAvailableRoom }`.
7. In `leave`, update the existing member to `left` and remain idempotent if already left.
8. Restrict join/leave to authenticated students; public detail/list still require authentication but no guild membership.

Use `@Controller("rooms/public")`, `@UseGuards(AuthGuard)`, `@CurrentUser()`, and DTO validation matching existing controller conventions. Register the controller and provider in `AppModule`.

- [ ] **Step 4: Run the targeted API suite and inspect counts**

Run:

```bash
pnpm --filter api exec vitest run test/public-rooms.spec.ts
```

Expected: all public-room tests pass, including exact `10` active members under concurrency.

- [ ] **Step 5: Commit public-room API behavior**

```bash
git add apps/api/src/modules/rooms/rooms.types.ts apps/api/src/modules/rooms/public-rooms.service.ts apps/api/src/modules/rooms/public-rooms.controller.ts apps/api/src/app.module.ts apps/api/test/public-rooms.spec.ts
git commit -m "feat: add searchable ten-seat public rooms"
```

### Task 3: Connect public rooms to chat messages and provision guild spaces

**Files:**
- Modify: `apps/api/src/modules/chat/chat.service.ts`
- Modify: `apps/api/test/chat-access.spec.ts`
- Modify: `apps/api/src/modules/guilds/guilds.service.ts`
- Modify: `apps/api/test/guild-flow.spec.ts`

**Interfaces:**
- `ChatService.getRoomPayload` accepts `collab-room-###` IDs and returns a public-room payload without a fake student owner.
- `ChatService.resolveViewerRole` returns `public_member` only for active `RoomMember` records and retains `owner`, `guest`, `teacher` behavior for legacy rooms.
- `GuildsService.create` creates/ensures `room-guild-{guildId}` inside the existing transaction.

- [ ] **Step 1: Write failing chat and guild regression tests**

Add tests that a non-guild student can read a public room, only an active member can post, leaving removes post permission, and a created guild returns a real guild room record. Assert an active guild with more than 10 seeded members remains accessible and is not rejected for capacity.

- [ ] **Step 2: Run the targeted tests and confirm the expected red state**

```bash
pnpm --filter api exec vitest run test/chat-access.spec.ts test/guild-flow.spec.ts
```

Expected: public room IDs fail the legacy `room-chat-{studentId}` parser or guild room provisioning is absent.

- [ ] **Step 3: Add public-room branches without changing legacy branches**

In `ChatService`, detect a public room by loading `Room.visibility=public`; return room metadata, member summaries, messages, `viewerRole: "public_member" | "public_viewer"`, `canSubmit: false`, and no fabricated agent session. In `createMessage`, permit only `public_member` and continue to reject teachers. Keep `room-chat-*` grant logic unchanged. For `room-guild-*`, validate active guild membership before returning or posting.

In `GuildsService.create`, after `guild.create`, create a `Room` with `id: room-guild-${guild.id}`, `visibility: guild`, `guildId`, `type: guild_hall`, `name: ${guild.name} 专属空间`; keep the whole operation in the existing transaction.

- [ ] **Step 4: Run targeted tests and the existing chat/guild suites**

```bash
pnpm --filter api exec vitest run test/chat-access.spec.ts test/guild-flow.spec.ts test/room-access.spec.ts
```

Expected: public-member messaging and guild-space initialization pass; existing personal-room grants remain green.

- [ ] **Step 5: Commit chat integration**

```bash
git add apps/api/src/modules/chat/chat.service.ts apps/api/test/chat-access.spec.ts apps/api/src/modules/guilds/guilds.service.ts apps/api/test/guild-flow.spec.ts
git commit -m "feat: connect public chat and guild spaces"
```

### Task 4: Add Web API client and public collaboration page

**Files:**
- Modify: `apps/web/src/lib/api-client.ts`
- Modify: `apps/web/src/lib/api-client.test.ts`
- Create: `apps/web/src/components/chat/public-room-panel.tsx`
- Create: `apps/web/src/components/chat/public-room-panel.test.tsx`
- Create: `apps/web/src/app/chat/public/page.tsx`
- Create: `apps/web/src/app/chat/public/page.test.tsx`

**Interfaces:**
- `getPublicRoomsSafe(zone: string, query: string | undefined, token: string): Promise<ApiPayloadState<PublicRoomSummary[]>>`
- `getPublicRoomDetail(roomId: string, token: string): Promise<PublicRoomDetail>`
- `joinPublicRoom(roomId: string, token: string): Promise<PublicRoomJoinResult>`
- `leavePublicRoom(roomId: string, token: string): Promise<PublicRoomSummary>`
- `PublicRoomPanel` receives serialized initial list/detail and owns search/join/leave feedback.

- [ ] **Step 1: Write failing API-client tests**

Assert exact URLs, `Authorization` headers, `POST` methods, and JSON bodies for list/search/join/leave. Add safe fallback tests that return `[]` with `degraded: true` when the API is unavailable.

- [ ] **Step 2: Run Web API-client tests to confirm red**

```bash
pnpm --filter web exec vitest run src/lib/api-client.test.ts -t "public room"
```

Expected: missing exported functions or unmatched fetch calls.

- [ ] **Step 3: Implement client types and request helpers**

Import `PublicRoomSummary` from `contracts`, add `PublicRoomDetail`/`PublicRoomJoinResult` types, and implement helpers with `encodeURIComponent`, `toAuthHeaders(token)`, `cache: "no-store"`, and `fetchJsonSafe` fallback values that never invent member counts.

- [ ] **Step 4: Write failing component/page tests**

`public-room-panel.test.tsx` must cover:

- renders `协作室-001` and `7/10`;
- submits `001` search;
- joins an available room and shows `已在协作室-001`;
- disables a full room and displays `可加入协作室-002`;
- handles `ROOM_FULL` without optimistic occupancy.

`page.test.tsx` must cover authenticated rendering and API-degraded empty state.

- [ ] **Step 5: Run component/page tests to confirm red**

```bash
pnpm --filter web exec vitest run src/components/chat/public-room-panel.test.tsx src/app/chat/public/page.test.tsx
```

Expected: missing component/page modules.

- [ ] **Step 6: Implement the public page and client panel**

The server page uses `getServerSession`, calls `getPublicRoomsSafe("collab-room", query, token)`, and renders a page-level degraded banner when the API is unavailable. The client panel uses `loadSession`, calls join/leave helpers, and keeps the server member count unchanged until a successful response. The room detail uses `RoomMessages` with `readOnly={false}` only for an active public member.

- [ ] **Step 7: Run the Web tests and commit**

```bash
pnpm --filter web exec vitest run src/lib/api-client.test.ts src/components/chat/public-room-panel.test.tsx src/app/chat/public/page.test.tsx
git add apps/web/src/lib/api-client.ts apps/web/src/lib/api-client.test.ts apps/web/src/components/chat/public-room-panel.tsx apps/web/src/components/chat/public-room-panel.test.tsx apps/web/src/app/chat/public/page.tsx apps/web/src/app/chat/public/page.test.tsx
git commit -m "feat: add public collaboration room web entry"
```

Expected: all selected Web tests pass.

### Task 5: Make the pixel-world collaboration zone public and add guild-space entry separation

**Files:**
- Modify: `apps/web/src/app/page.tsx`
- Modify: `apps/web/src/components/world/world-shell.tsx`
- Modify: `apps/web/src/components/world/world-shell.test.tsx`
- Modify: `apps/web/src/components/world/teacher-observer-panel.tsx`
- Modify: `apps/web/src/components/world/teacher-observer-panel.test.tsx`

**Interfaces:**
- `WorldShell` no longer treats `canEnterCollabRoom=false` as a disabled public zone.
- Public collaboration quick action routes to `/chat/public`.
- Guild link continues to route to `/guilds` and displays guild-only status there.

- [ ] **Step 1: Write failing world-shell tests**

Change/add tests that render `WorldShell` without a guild workspace and assert the `协作室` tab is enabled, has no “加入工会后开放私有协作室” title, and the public chat action points to `/chat/public`. Add a teacher-observer test that labels the zone “公共交流区” rather than “私有协作室”.

- [ ] **Step 2: Run the targeted tests and verify red**

```bash
pnpm --filter web exec vitest run src/components/world/world-shell.test.tsx src/components/world/teacher-observer-panel.test.tsx
```

Expected: existing guild-gated assertions fail.

- [ ] **Step 3: Implement the public-zone navigation changes**

In `apps/web/src/app/page.tsx`, keep `getMyGuildWorkspaceSafe` only for the guild link/label, but allow `requestedZone === "collab-room"` regardless of guild membership. In `world-shell.tsx`, remove the redirect to `/guilds` from `switchZone`, remove the disabled state/title for the public tab, use “协作室” as the tab label, and change the bottom-left link to `/chat/public` with “💬 公共交流”. Keep the guild toolbar link and existing guild workspace page unchanged.

- [ ] **Step 4: Run the world-shell tests and commit**

```bash
pnpm --filter web exec vitest run src/components/world/world-shell.test.tsx src/components/world/teacher-observer-panel.test.tsx
git add apps/web/src/app/page.tsx apps/web/src/components/world/world-shell.tsx apps/web/src/components/world/world-shell.test.tsx apps/web/src/components/world/teacher-observer-panel.tsx apps/web/src/components/world/teacher-observer-panel.test.tsx
git commit -m "feat: open collaboration zone as public space"
```

### Task 6: Add end-to-end coverage and complete verification

**Files:**
- Create: `apps/web/tests/e2e/public-collab-room.spec.ts`
- Modify: `apps/web/tests/e2e/smoke.spec.ts` only if a stable public-room link assertion belongs in the existing smoke flow.
- Modify: `README.md` only if the local runbook needs the public room route documented.

**Interfaces:**
- E2E exercises the public page through the real API contract and confirms the guild page remains a separate destination.

- [ ] **Step 1: Write the failing E2E flow**

Add a Playwright test that logs in a student fixture, opens `/chat/public`, searches `001`, joins the available room, verifies `协作室-001` and `1/10`, then verifies the page still exposes `/guilds` as a separate link. Add a seeded full-room case that expects the `ROOM_FULL` message and `协作室-002` suggestion.

- [ ] **Step 2: Run the E2E test to confirm the expected red state**

```bash
pnpm --filter web exec playwright test tests/e2e/public-collab-room.spec.ts --project=chromium
```

Expected: missing route or missing public-room controls before the implementation is complete.

- [ ] **Step 3: Stabilize fixtures and run the full verification set**

Run in this order:

```bash
pnpm --filter contracts test
pnpm --filter api exec vitest run test/public-rooms.spec.ts test/chat-access.spec.ts test/guild-flow.spec.ts test/room-access.spec.ts
pnpm --filter web test
pnpm test:e2e
pnpm build
git diff --check
```

Expected: zero failed tests, E2E green, build exit code 0, and no whitespace errors. If a failure is unrelated to this feature, isolate it with a direct file-path command before changing implementation code.

- [ ] **Step 4: Commit E2E/runbook updates and review the final diff**

```bash
git add apps/web/tests/e2e/public-collab-room.spec.ts README.md
git commit -m "test: verify public collaboration room flow"
git status --short
git log --oneline -8
```

Keep unrelated pre-existing worktree changes untouched.

## Self-review checklist

- Spec coverage: data model/seed is Task 1; capacity and auto-next-room are Task 2; chat and guild permissions are Task 3; API client/UI are Task 4; pixel-world public entry is Task 5; E2E/build/regression is Task 6.
- Placeholder scan: no未完成占位描述或“稍后补充”步骤。
- Type consistency: `PublicRoomSummary` is defined in Task 1, consumed by Task 2 and Task 4; `PublicRoomJoinResult` is defined by the service/controller in Task 2 and consumed by Task 4; `/chat/public` is introduced in Task 4 and linked in Task 5.
- Scope: no classroom, submission, review, or four-zone ID is changed; public room state remains backend-owned.
