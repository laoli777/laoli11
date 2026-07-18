import { describe, expect, it, vi } from "vitest";
import { T, ZONE_DEFS } from "./zone-config";
import {
  buildOfficeTilesForZone,
  bindNpcConversationTarget,
  buildWorkstationTextureManifest,
  buildWorkstationVisualConfig,
  buildWorkstationsLayout,
  buildWorkstationsWalkGraph,
  buildWorldPreBoot,
  buildWorldPostBoot,
  buildZoneAgentRoster,
  resolveActorLayering,
  resolveControlledDestination,
  shouldRenderOnlineAvatar,
  syncNpcInteractionTarget,
  shouldRebuildSceneForResize,
  getAmbientParticleProfile,
} from "./phaser-scene";

describe("bindNpcConversationTarget", () => {
  it("keeps the visible NPC sprite clickable while its container moves", () => {
    const setInteractive = vi.fn();
    const on = vi.fn();
    const openConversation = vi.fn();
    const target = { setInteractive, on };

    expect(bindNpcConversationTarget(target, openConversation)).toBe(target);
    expect(setInteractive).toHaveBeenCalledWith({ useHandCursor: true });
    expect(on).toHaveBeenCalledWith("pointerdown", openConversation);

    const listener = on.mock.calls[0]?.[1] as (() => void) | undefined;
    listener?.();
    expect(openConversation).toHaveBeenCalledTimes(1);
  });

  it("keeps a scene-level click zone aligned with a routed NPC", () => {
    const setPosition = vi.fn();

    syncNpcInteractionTarget({ setPosition }, { x: 468, y: 320 });

    expect(setPosition).toHaveBeenCalledWith(468, 308);
  });
});

describe("buildWorldPostBoot", () => {
  it("loads the controlled Agent before the initial scene starts", () => {
    const set = vi.fn();
    const sender = vi.fn();
    const avatars = [{ studentId: "student-self" }];
    const preBoot = buildWorldPreBoot({
      controlledAgentId: "student-self",
      avatars: avatars as never,
      avatarMoveSender: sender,
      dashboard: { currentDay: 6, onlineCount: 4 },
    });

    preBoot({ registry: { set } });

    expect(set).toHaveBeenCalledWith("controlled-agent-id", "student-self");
    expect(set).toHaveBeenCalledWith("agent-avatars", avatars);
    expect(set).toHaveBeenCalledWith("world-dashboard", {
      currentDay: 6,
      onlineCount: 4,
    });
    expect(set).toHaveBeenCalledWith("avatar-move-sender", sender);
  });

  it("starts the initial scene only after Phaser finishes booting", () => {
    const start = vi.fn();
    const postBoot = buildWorldPostBoot("lobby");

    postBoot({ scene: { start } });

    expect(start).toHaveBeenCalledWith("lobby");
  });
});

describe("public hall avatar visibility", () => {
  it("renders a character only when the backend confirms an online avatar", () => {
    expect(shouldRenderOnlineAvatar(undefined)).toBe(false);
    expect(shouldRenderOnlineAvatar({ studentId: "student-1", displayName: "Lin", status: "offline", currentZone: "lobby", lastActiveAt: "", activitySummary: "离线" })).toBe(false);
    expect(shouldRenderOnlineAvatar({ studentId: "student-1", displayName: "Lin", status: "online", currentZone: "lobby", lastActiveAt: "", activitySummary: "在线" })).toBe(true);
  });

  it("maps real connected account ids onto runtime character slots", () => {
    const lobby = ZONE_DEFS.find((zone) => zone.id === "lobby")!;
    const roster = buildZoneAgentRoster(
      lobby,
      [{
        studentId: "teacher-real-id",
        displayName: "Teacher Lin",
        status: "online",
        currentZone: "lobby",
        lastActiveAt: "",
        activitySummary: "Codex CLI 在线",
        ownerRole: "teacher",
        agentRole: null,
        visualRole: "lead",
      }],
      "teacher-real-id",
    );

    expect(roster).toHaveLength(1);
    expect(roster[0]).toMatchObject({
      id: "connected-agent-teacher-real-id",
      studentId: "teacher-real-id",
      label: "Teacher Lin",
      routeId: undefined,
    });
  });

  it("restores the signed-in Agent position inside a public room", () => {
    const lobby = ZONE_DEFS.find((zone) => zone.id === "lobby")!;
    const roster = buildZoneAgentRoster(
      lobby,
      [{
        studentId: "student-self",
        displayName: "自己的 Agent",
        status: "online",
        currentZone: "lobby",
        lastActiveAt: null,
        activitySummary: "空闲",
        agentRole: "frontend-developer",
        visualRole: "coder",
        position: {
          zone: "lobby",
          x: 620,
          y: 360,
          facing: "right",
          revision: 3,
          updatedAt: "2026-07-15T08:00:00.000Z",
        },
      }],
      "student-self",
    );

    expect(roster[0]).toMatchObject({
      studentId: "student-self",
      x: 620,
      y: 360,
      facing: "right",
      routeId: undefined,
    });
  });

  it("keeps click-to-move destinations inside the visible room", () => {
    expect(resolveControlledDestination(-20, 900, 960, 540)).toEqual({
      x: 36,
      y: 492,
    });
  });

  it("renders only the signed-in student's selected Agent in a private workstation", () => {
    const workstations = ZONE_DEFS.find((zone) => zone.id === "workstations")!;
    const roster = buildZoneAgentRoster(
      workstations,
      [
        {
          studentId: "student-self",
          displayName: "自己的 Agent",
          status: "online",
          currentZone: "workstations",
          lastActiveAt: null,
          activitySummary: "空闲",
          agentRole: "qa",
          visualRole: "files",
          position: {
            zone: "workstations",
            x: 500,
            y: 300,
            facing: "left",
            revision: 7,
            updatedAt: "2026-07-15T08:00:00.000Z",
          },
        },
        {
          studentId: "student-other",
          displayName: "别人的 Agent",
          status: "online",
          currentZone: "workstations",
          lastActiveAt: null,
          activitySummary: "空闲",
          agentRole: "frontend-developer",
          visualRole: "coder",
          position: {
            zone: "workstations",
            x: 480,
            y: 140,
            facing: "down",
            revision: 2,
            updatedAt: "2026-07-15T08:00:00.000Z",
          },
        },
      ],
      "student-self",
    );

    expect(roster).toHaveLength(1);
    expect(roster[0]).toMatchObject({
      studentId: "student-self",
      x: 500,
      y: 300,
      facing: "left",
      outfit: "purple-shirt",
      seated: false,
      routeId: undefined,
    });
  });

  it("seats a task-locked Agent at its real role workstation", () => {
    const workstations = ZONE_DEFS.find((zone) => zone.id === "workstations")!;
    const roster = buildZoneAgentRoster(
      workstations,
      [{
        studentId: "student-self",
        displayName: "自己的 Agent",
        status: "reviewing",
        currentZone: "workstations",
        lastActiveAt: null,
        activitySummary: "AI 初评中",
        agentRole: "frontend-developer",
        visualRole: "coder",
        movementLocked: true,
        movementLockReason: "reviewing",
        position: {
          zone: "workstations",
          x: 316,
          y: 214,
          facing: "left",
          revision: 8,
          updatedAt: "2026-07-16T08:00:00.000Z",
        },
      }],
      "student-self",
    );

    expect(roster[0]).toMatchObject({
      outfit: "green-jacket",
      x: 316,
      y: 214,
      seated: true,
      pose: "focus",
    });
  });

  it("does not create a fake workstation Agent before role and position truth exist", () => {
    const workstations = ZONE_DEFS.find((zone) => zone.id === "workstations")!;
    const roster = buildZoneAgentRoster(
      workstations,
      [{
        studentId: "student-self",
        displayName: "尚未选角",
        status: "online",
        currentZone: "workstations",
        lastActiveAt: null,
        activitySummary: "等待接入",
        agentRole: null,
        visualRole: null,
      }],
      "student-self",
    );

    expect(roster).toEqual([]);
  });
});

describe("buildWorkstationsLayout", () => {
  it("returns the office composition anchors from the reference", () => {
    const layout = buildWorkstationsLayout(960, 540);

    expect(layout.roomRect).toEqual({ x: 22, y: 28, width: 916, height: 486 });
    expect(layout.wallBand).toEqual({ x: 88, y: 44, width: 704, height: 76 });
    expect(layout.doubleDeskAnchors).toEqual([
      { x: 122, y: 214 },
      { x: 316, y: 214 },
      { x: 122, y: 348 },
      { x: 316, y: 348 },
    ]);
    expect(layout.focusDesk).toEqual({ x: 482, y: 454 });
    expect(layout.loungeRect).toEqual({ x: 568, y: 120, width: 334, height: 300 });
    expect(layout.corridorRect).toEqual({ x: 406, y: 122, width: 140, height: 348 });
    expect(layout.reviewRoom).toEqual({ x: 748, y: 382, width: 142, height: 112 });
    expect(layout.reviewDoor).toEqual({ x: 820, y: 438 });
    expect(layout.taskBoard).toEqual({ x: 340, y: 72 });
    expect(layout.topPanels.map((panel) => panel.id)).toEqual([
      "agent-guild",
      "task-board",
      "status",
      "announcement",
    ]);
    expect(layout.routeLegend).toEqual({ x: 804, y: 142, width: 122, height: 100 });
    expect(layout.behaviorLegend).toEqual({ x: 42, y: 406, width: 156, height: 92 });
    expect(layout.walkerAnchors).toEqual([
      { x: 468, y: 142 },
      { x: 590, y: 248 },
    ]);
    expect(layout.cameraZoom).toBe(1.08);
  });
});

describe("buildWorkstationTextureManifest", () => {
  it("declares the generated sprite textures used by the reference workstation scene", () => {
    const manifest = buildWorkstationTextureManifest();

    expect(manifest.furniture).toEqual([
      "desk-single",
      "desk-lead",
      "lounge-sofa",
      "coffee-counter",
      "water-cooler",
      "review-door",
    ]);
    expect(manifest.characters).toEqual([
      "agent-seated-blue-shirt",
      "agent-seated-green-jacket",
      "agent-seated-purple-shirt",
      "agent-seated-orange-jacket",
      "agent-seated-navy-lead",
      "npc-walking-teal-staff",
      "npc-walking-gray-visitor",
    ]);
  });
});

describe("buildWorkstationVisualConfig", () => {
  it("keeps routes functional without drawing route guides", () => {
    expect(buildWorkstationVisualConfig()).toEqual({
      showRouteOverlay: false,
      showRouteLegends: false,
    });
  });
});

describe("buildWorkstationsWalkGraph", () => {
  it("defines stable walkable nodes and obstacle rectangles for the office", () => {
    const graph = buildWorkstationsWalkGraph(960, 540);

    expect(graph.nodes.map((node) => node.id)).toEqual([
      "browser-desk",
      "coder-desk",
      "files-desk",
      "ops-desk",
      "browser-aisle",
      "coder-aisle",
      "workstation-aisle-east",
      "lead-station",
      "task-board",
      "main-corridor-north",
      "main-corridor-mid",
      "main-corridor-south",
      "lounge-entry",
      "coffee-counter",
      "review-door",
      "display-wall",
      "guild-sign",
      "announcement-panel",
    ]);
    expect(graph.obstacles).toEqual([
      { id: "desk-cluster-a", x: 76, y: 164, width: 296, height: 254 },
      { id: "lead-desk", x: 396, y: 420, width: 168, height: 76 },
      { id: "lounge-block", x: 568, y: 120, width: 334, height: 300 },
      { id: "review-room", x: 748, y: 382, width: 142, height: 112 },
    ]);
    expect(graph.nodes.find((node) => node.id === "coffee-counter")).toEqual({
      id: "coffee-counter",
      x: 744,
      y: 356,
    });
  });

  it("defines deterministic movement routes that use valid nodes", () => {
    const graph = buildWorkstationsWalkGraph(960, 540);
    const nodeIds = new Set(graph.nodes.map((node) => node.id));

    expect(graph.routes.map((route) => route.id)).toEqual([
      "browser-board-loop",
      "coder-board-loop",
      "files-lounge-loop",
      "ops-review-loop",
      "lead-review-loop",
      "staff-patrol-loop",
      "visitor-lounge-loop",
    ]);
    expect(graph.routes.find((route) => route.id === "coder-board-loop")?.nodeIds).toEqual([
      "coder-desk",
      "coder-aisle",
      "workstation-aisle-east",
      "main-corridor-mid",
      "main-corridor-north",
      "task-board",
      "main-corridor-north",
      "main-corridor-mid",
      "workstation-aisle-east",
      "coder-aisle",
      "coder-desk",
    ]);
    expect(
      graph.routes.every((route) =>
        route.nodeIds.every((nodeId) => nodeIds.has(nodeId)),
      ),
    ).toBe(true);
  });
});

describe("resolveActorLayering", () => {
  it("keeps overlays visible and follows moving actors in dedicated rooms", () => {
    expect(resolveActorLayering("collab-room", 320, 58)).toEqual({
      actorDepth: 420,
      auraDepth: 419,
      bubbleDepth: 1000,
      labelY: 262,
    });
  });

  it("sorts workstation walkers without escaping the workstation depth band", () => {
    const north = resolveActorLayering("workstations", 140, 58);
    const south = resolveActorLayering("workstations", 420, 58);

    expect(north.actorDepth).toBeLessThan(south.actorDepth);
    expect(north.actorDepth).toBeGreaterThan(4);
    expect(south.actorDepth).toBeLessThan(6);
    expect(south.labelY).toBe(362);
  });
});

describe("shouldRebuildSceneForResize", () => {
  it("rebuilds dedicated scene coordinates only when the viewport changes", () => {
    expect(shouldRebuildSceneForResize({ width: 960, height: 540 }, { width: 960, height: 540 })).toBe(false);
    expect(shouldRebuildSceneForResize({ width: 960, height: 540 }, { width: 720, height: 540 })).toBe(true);
    expect(shouldRebuildSceneForResize({ width: 960, height: 540 }, { width: 960, height: 720 })).toBe(true);
  });
});

describe("ambient pixel dojo motion", () => {
  it("uses restrained per-zone particle rhythms instead of a constant flood", () => {
    expect(getAmbientParticleProfile("lobby")).toEqual({
      color: "#f2c46d",
      frequency: 1050,
      lifespan: 7200,
      speed: [3, 8],
    });
    expect(getAmbientParticleProfile("workstations")).toEqual({
      color: "#3e8192",
      frequency: 900,
      lifespan: 6800,
      speed: [4, 12],
    });
  });
});

describe("buildOfficeTilesForZone", () => {
  it("uses gray tile workspace with a wood lounge for workstations", () => {
    const zone = ZONE_DEFS.find((item) => item.id === "workstations")!;
    const data = buildOfficeTilesForZone(48, 30, zone, 960, 540);

    expect(data[2][8]).toBe(T.FLOOR + 1);
    expect(data[12][9]).toBe(T.STONE + 1);
    expect(data[23][36]).toBe(T.WOOD + 1);
    expect(data[23][42]).toBe(T.WOOD_ALT + 1);
  });

  it("uses a dedicated lobby floor instead of the generic cross paths", () => {
    const zone = ZONE_DEFS.find((item) => item.id === "lobby")!;
    const data = buildOfficeTilesForZone(48, 30, zone, 960, 540);

    expect(data[4][4]).toBe(T.FLOOR + 1);
    expect(data[12][6]).toBe(T.WOOD + 1);
    expect(data[20][24]).toBe(T.STONE + 1);
    expect(data[20][40]).toBe(T.FLOOR + 1);
  });

  it("uses a continuous collaboration floor with one meeting rug", () => {
    const zone = ZONE_DEFS.find((item) => item.id === "collab-room")!;
    const data = buildOfficeTilesForZone(48, 30, zone, 960, 540);

    expect(data[5][5]).toBe(T.WOOD + 1);
    expect(data[17][22]).toBe(T.FLOOR + 1);
    expect(data[17][8]).toBe(T.WOOD_ALT + 1);
    expect(data[26][22]).toBe(T.WOOD + 1);
  });

  it("uses a narrow review aisle without route-like floor grids", () => {
    const zone = ZONE_DEFS.find((item) => item.id === "review-station")!;
    const data = buildOfficeTilesForZone(48, 30, zone, 960, 540);

    expect(data[8][8]).toBe(T.STONE + 1);
    expect(data[24][23]).toBe(T.ROAD_ALT + 1);
    expect(data[24][12]).toBe(T.STONE_ALT + 1);
    expect(data[24][36]).toBe(T.STONE + 1);
  });

  it("uses four stable functional areas for Agent Lab", () => {
    const zone = ZONE_DEFS.find((item) => item.id === "agent-lab")!;
    const data = buildOfficeTilesForZone(48, 30, zone, 960, 540);

    expect(data[5][6]).toBe(T.WOOD + 1);
    expect(data[5][30]).toBe(T.FLOOR + 1);
    expect(data[20][6]).toBe(T.WOOD_ALT + 1);
    expect(data[20][30]).toBe(T.STONE + 1);
    expect(data[15][24]).toBe(T.ROAD + 1);
  });
});
