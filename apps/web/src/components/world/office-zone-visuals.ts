import { buildCollabRoomLayout } from "./collab-room-layout";
import { buildLobbyLayout } from "./lobby-layout";
import { buildReviewStationLayout } from "./review-station-layout";
import { PIXEL_DOJO_PALETTE } from "./pixel-dojo-theme";
import {
  EMPTY_OFFICE_ZONE_RUNTIME,
  buildReviewRuntimeCards,
  type OfficeZoneRuntimeSnapshot,
} from "./office-zone-runtime";

type Scene = import("phaser").Scene;
type Container = import("phaser").GameObjects.Container;
type Graphics = import("phaser").GameObjects.Graphics;

export type LobbyDashboardMetrics = {
  currentDay: number;
  onlineCount: number;
  dataState?: "live" | "degraded";
};

export const OFFICE_ZONE_DEPTHS = {
  wall: 10,
  floor: 20,
  fixtures: 40,
  effects: 900,
  labels: 1000,
} as const;

/** Semantic motifs used by the production 静心代码道场 lobby renderer. */
export const PIXEL_DOJO_LOBBY_MOTIFS = [
  "cedar-welcome-desk",
  "shoji-backdrop",
  "bamboo-garden",
  "stone-lantern",
  "raked-gravel-path",
  "cedar-entry-gate",
  "moss-stone-border",
  "lantern-glow",
] as const;

export const PIXEL_DOJO_COLLAB_LAYOUT = {
  center: "round-low-table",
  seats: "floor-cushions",
  edge: "koi-garden",
} as const;

export const PIXEL_DOJO_REVIEW_LAYOUT = {
  floor: "raised-tatami",
  desk: "teacher-long-desk",
  wall: "submission-display",
  lighting: "symmetric-lanterns",
} as const;

export const PIXEL_DOJO_WORKSTATION_LAYOUT = {
  deskCount: 6,
  divider: "bamboo",
  monitorGlow: "low-contrast-blue-green",
  floor: "cedar",
} as const;

export const PIXEL_DOJO_WORKSTATION_FALLBACK_MOTIFS = [
  "cedar-grid-floor",
  "bamboo-focus-bays",
  "shoji-light-panels",
  "safe-status-scroll",
] as const;

export function buildWorkstationFallbackVisualConfig(dataState: "live" | "degraded") {
  return dataState === "degraded"
    ? {
        mode: "safe-degraded" as const,
        title: "连接暂不可用",
        subtitle: "道场布局仍可浏览，实时 Agent 状态将在恢复后显示",
        showLiveValues: false,
      }
    : {
        mode: "live" as const,
        title: "Agent 工位区",
        subtitle: "实时运行状态已连接",
        showLiveValues: true,
  };
}

export type CollaborationHelpState = "none" | "open" | "claimed" | "resolved";

export function buildCollaborationHelpMarker(state: CollaborationHelpState) {
  if (state === "open") {
    return { state, label: "求助等待中", tone: "vermilion" as const, pulse: true };
  }
  if (state === "claimed") {
    return { state, label: "助教处理中", tone: "lantern" as const, pulse: true };
  }
  if (state === "resolved") {
    return { state, label: "求助已解决", tone: "moss" as const, pulse: false };
  }
  return { state, label: "求助台待命", tone: "water" as const, pulse: false };
}

type ReviewMarkerMetrics = {
  pendingCount?: number;
  queuedCount?: number;
  flaggedCount?: number;
};

export function buildReviewStatusMarkers(
  dataState: "live" | "degraded",
  metrics: ReviewMarkerMetrics | null,
) {
  const unavailable = dataState === "degraded" || !metrics;
  return [
    {
      key: "pending",
      label: "待评审",
      value: unavailable || metrics.pendingCount === undefined ? "--" : String(metrics.pendingCount),
      tone: "lantern" as const,
    },
    { key: "approve", label: "通过", value: "--", tone: "moss" as const },
    { key: "adjust", label: "需调整", value: "--", tone: "vermilion" as const },
    {
      key: "flagged",
      label: "重点关注",
      value: unavailable || metrics.flaggedCount === undefined ? "--" : String(metrics.flaggedCount),
      tone: "water" as const,
    },
  ] as const;
}

export function officeFootDepth(footY: number): number {
  return 100 + Math.round(footY);
}

export function formatLobbyClock(now = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}

export function buildLobbyDashboardCards(metrics: LobbyDashboardMetrics) {
  const currentDay = Number.isFinite(metrics.currentDay)
    ? Math.max(1, Math.trunc(metrics.currentDay))
    : 1;
  const onlineCount = Number.isFinite(metrics.onlineCount)
    ? Math.max(0, Math.trunc(metrics.onlineCount))
    : 0;

  return [
    {
      key: "today",
      x: 354,
      title: "TODAY",
      value: `DAY ${String(currentDay).padStart(2, "0")}`,
      color: 0x38bdf8,
      realtime: false,
    },
    {
      key: "online",
      x: 502,
      title: "ONLINE",
      value: metrics.dataState === "degraded"
        ? "UNAVAILABLE"
        : `${onlineCount} ${onlineCount === 1 ? "AGENT" : "AGENTS"}`,
      color: metrics.dataState === "degraded" ? 0xf59e0b : 0x22c55e,
      realtime: false,
    },
    {
      key: "clock",
      x: 650,
      title: "LOCAL TIME",
      value: formatLobbyClock(),
      color: 0xf59e0b,
      realtime: true,
    },
  ];
}

function getOfficeRuntime(scene: Scene): OfficeZoneRuntimeSnapshot {
  return (
    scene.game.registry.get("office-zone-runtime") as
      | OfficeZoneRuntimeSnapshot
      | undefined
  ) ?? EMPTY_OFFICE_ZONE_RUNTIME;
}

function onOfficeRuntimeChanged(
  scene: Scene,
  callback: (snapshot: OfficeZoneRuntimeSnapshot) => void,
) {
  scene.game.registry.events.on("office-zone-runtime-changed", callback);
  scene.events.once("shutdown", () => {
    scene.game.registry.events.off("office-zone-runtime-changed", callback);
  });
}

export function buildOfficeZoneVisualManifest() {
  return {
    lobby: [
      "studio-header",
      "cedar-entry-gate",
      "shoji-backdrop",
      "reception-desk",
      "waiting-sofa",
      "moss-stone-border",
      "lantern-glow",
      "announcement-wall",
      "portal-workstations",
      "portal-collab",
      "portal-review",
    ],
    "collab-room": [
      "collaboration-board",
      "round-table-back",
      "round-table-front",
      "six-seats",
      "materials-cabinet",
      "consensus-display",
    ],
    "review-station": [
      "review-status-screen",
      "decision-desk-back",
      "decision-desk-front",
      "waiting-benches",
      "quality-console",
      "presentation-spot",
    ],
    "agent-lab": [
      "lab-reception",
      "multi-agent-desks",
      "memory-evidence-table",
      "evaluation-release-gate",
    ],
    showRouteOverlay: false,
    showRouteLegends: false,
  } as const;
}

function layer(scene: Scene, depth: number, sx: number, sy: number): Container {
  const container = scene.add.container(0, 0);
  container.setScale(sx, sy);
  container.setDepth(depth);
  return container;
}

function graphics(scene: Scene, parent: Container): Graphics {
  const value = scene.add.graphics();
  parent.add(value);
  return value;
}

function text(
  scene: Scene,
  parent: Container,
  x: number,
  y: number,
  value: string,
  size = 12,
  color = "#f8fafc",
) {
  const label = scene.add.text(x, y, value, {
    color,
    fontSize: `${size}px`,
    fontFamily: "monospace",
    fontStyle: "bold",
    stroke: "#0f172a",
    strokeThickness: 2,
  });
  label.setOrigin(0.5, 0.5);
  parent.add(label);
  return label;
}

function drawRoomShell(scene: Scene, sx: number, sy: number, wallColor: number, trimColor: number) {
  const base = layer(scene, OFFICE_ZONE_DEPTHS.wall, sx, sy);
  const g = graphics(scene, base);
  g.fillStyle(0x111827, 0.34);
  g.fillRoundedRect(16, 22, 928, 500, 14);
  g.fillStyle(wallColor, 1);
  g.fillRoundedRect(22, 28, 916, 486, 10);
  g.fillStyle(0xe2e8f0, 1);
  g.fillRect(34, 136, 892, 366);
  g.fillStyle(trimColor, 1);
  g.fillRect(34, 124, 892, 12);
  g.fillRect(34, 498, 892, 6);
  g.fillStyle(0xffffff, 0.24);
  g.fillRect(42, 42, 876, 3);
  g.fillStyle(0x0f172a, 0.12);
  g.fillRect(34, 136, 892, 8);
  g.fillRect(34, 490, 892, 8);
  g.lineStyle(2, 0x0f172a, 0.34);
  g.strokeRoundedRect(22, 28, 916, 486, 10);
  for (let x = 46; x < 920; x += 48) {
    g.lineBetween(x, 136, x, 498);
  }
  for (let y = 136; y < 498; y += 48) {
    g.lineBetween(34, y, 926, y);
  }
  for (const x of [156, 480, 804]) {
    g.fillStyle(0xf8fafc, 0.46);
    g.fillRoundedRect(x - 58, 48, 116, 6, 3);
    g.fillStyle(0x38bdf8, 0.08);
    g.fillEllipse(x, 70, 156, 34);
  }
}

function drawPlant(scene: Scene, parent: Container, x: number, y: number) {
  const g = graphics(scene, parent);
  g.fillStyle(0x0f172a, 0.16);
  g.fillEllipse(x, y + 2, 36, 9);
  g.fillStyle(0x713f12, 1);
  g.fillRect(x - 14, y - 20, 28, 20);
  g.fillStyle(0x92400e, 1);
  g.fillRect(x - 11, y - 18, 22, 14);
  g.fillStyle(0x166534, 1);
  g.fillEllipse(x, y - 32, 34, 28);
  g.fillStyle(0x22c55e, 1);
  g.fillEllipse(x - 8, y - 42, 14, 30);
  g.fillEllipse(x + 8, y - 42, 14, 30);
  g.fillEllipse(x, y - 52, 12, 34);
  g.fillStyle(0xffffff, 0.16);
  g.fillEllipse(x - 5, y - 48, 5, 18);
}

function drawDojoRoomShell(scene: Scene, sx: number, sy: number) {
  const base = layer(scene, OFFICE_ZONE_DEPTHS.wall, sx, sy);
  const g = graphics(scene, base);
  const p = PIXEL_DOJO_PALETTE;
  // Cedar frame, shoji panels and a pale stone floor keep the world readable
  // while preserving the existing 960x540 collision/camera coordinate space.
  g.fillStyle(p.indigoShadow, 0.9);
  g.fillRoundedRect(16, 22, 928, 500, 14);
  g.fillStyle(p.cedarDark, 1);
  g.fillRoundedRect(22, 28, 916, 486, 10);
  g.fillStyle(p.parchment, 1);
  g.fillRoundedRect(34, 136, 892, 366, 4);
  g.fillStyle(p.stone, 1);
  g.fillRect(34, 124, 892, 12);
  g.fillStyle(p.cedar, 1);
  g.fillRect(34, 498, 892, 6);
  // Shoji rhythm is deliberately low-contrast so actors remain the focus.
  g.fillStyle(p.parchment, 0.35);
  g.lineStyle(1, p.cedar, 0.28);
  for (let x = 46; x < 920; x += 48) g.lineBetween(x, 136, x, 498);
  for (let y = 136; y < 498; y += 48) g.lineBetween(34, y, 926, y);
  g.lineStyle(2, p.cedarDark, 0.48);
  g.strokeRoundedRect(22, 28, 916, 486, 10);
  for (const x of [156, 480, 804]) {
    g.fillStyle(p.parchment, 0.52);
    g.fillRoundedRect(x - 58, 48, 116, 6, 3);
    g.fillStyle(p.lantern, 0.15);
    g.fillEllipse(x, 70, 156, 34);
  }
}

function drawBambooGarden(scene: Scene, parent: Container, x: number, y: number, scale = 1) {
  const g = graphics(scene, parent);
  const p = PIXEL_DOJO_PALETTE;
  const s = Math.max(0.5, scale);
  g.fillStyle(p.indigoShadow, 0.16);
  g.fillEllipse(x, y + 4 * s, 82 * s, 16 * s);
  g.fillStyle(p.stone, 0.9);
  g.fillRoundedRect(x - 42 * s, y - 8 * s, 84 * s, 22 * s, 6);
  for (const dx of [-24, -8, 10, 26]) {
    g.fillStyle(p.bamboo, 1);
    g.fillRect(x + dx * s, y - 64 * s, 6 * s, 64 * s);
    g.fillStyle(p.moss, 1);
    g.fillRect(x + (dx - 1) * s, y - 50 * s, 8 * s, 4 * s);
    g.fillRect(x + (dx - 1) * s, y - 27 * s, 8 * s, 4 * s);
    g.fillStyle(p.bamboo, 0.88);
    g.fillEllipse(x + (dx - 8) * s, y - 70 * s, 22 * s, 12 * s);
    g.fillEllipse(x + (dx + 8) * s, y - 78 * s, 24 * s, 12 * s);
  }
  // Tiny pixel ties make the bamboo read as a hand-authored cluster instead
  // of four repeated columns while keeping the 16px grid rhythm.
  g.fillStyle(p.lantern, 0.78);
  for (const dx of [-24, -8, 10, 26]) {
    g.fillRect(x + (dx - 2) * s, y - 43 * s, 10 * s, 2 * s);
  }
  g.fillStyle(p.moss, 0.7);
  g.fillEllipse(x - 36 * s, y - 58 * s, 18 * s, 8 * s);
  g.fillEllipse(x + 38 * s, y - 48 * s, 18 * s, 8 * s);
}

function drawStoneLantern(scene: Scene, parent: Container, x: number, y: number) {
  const g = graphics(scene, parent);
  const p = PIXEL_DOJO_PALETTE;
  g.fillStyle(p.indigoShadow, 0.18);
  g.fillEllipse(x, y + 4, 34, 8);
  g.fillStyle(p.stone, 1);
  g.fillRect(x - 9, y - 32, 18, 32);
  g.fillRect(x - 15, y - 38, 30, 7);
  g.fillStyle(p.vermilion, 1);
  g.fillRect(x - 12, y - 60, 24, 22);
  g.fillStyle(p.lantern, 0.95);
  g.fillRect(x - 7, y - 54, 14, 10);
  g.fillStyle(p.cedarDark, 1);
  g.fillRect(x - 15, y - 63, 30, 4);
  g.fillStyle(p.parchment, 0.42);
  g.fillRect(x - 10, y - 35, 20, 3);
  g.fillStyle(p.stone, 0.66);
  g.fillRect(x - 13, y - 2, 26, 4);
}

function drawLanternGlow(scene: Scene, parent: Container, x: number, y: number) {
  const p = PIXEL_DOJO_PALETTE;
  const glow = graphics(scene, parent);
  glow.fillStyle(p.lantern, 0.12);
  glow.fillEllipse(x, y - 46, 104, 70);
  glow.fillStyle(p.lantern, 0.2);
  glow.fillEllipse(x, y - 48, 46, 34);
  glow.setAlpha(0.76);
  scene.tweens.add({
    targets: glow,
    alpha: { from: 0.58, to: 0.84 },
    duration: 1800,
    yoyo: true,
    repeat: -1,
    ease: "Sine.easeInOut",
  });
}

function drawCedarEntryGate(scene: Scene, parent: Container, x: number, y: number) {
  const g = graphics(scene, parent);
  const p = PIXEL_DOJO_PALETTE;
  g.fillStyle(p.indigoShadow, 0.2);
  g.fillEllipse(x, y + 8, 170, 16);
  // Torii-like entry frame, aligned to the south walk anchor.
  g.fillStyle(p.cedarDark, 1);
  g.fillRect(x - 74, y - 58, 14, 66);
  g.fillRect(x + 60, y - 58, 14, 66);
  g.fillStyle(p.vermilion, 1);
  g.fillRect(x - 90, y - 72, 180, 12);
  g.fillRect(x - 76, y - 58, 152, 7);
  g.fillStyle(p.cedar, 1);
  g.fillRect(x - 74, y - 48, 148, 8);
  g.fillStyle(p.parchment, 0.9);
  g.fillRect(x - 30, y - 39, 60, 18);
  g.fillStyle(p.cedarDark, 1);
  g.fillRect(x - 24, y - 36, 48, 2);
  g.fillRect(x - 18, y - 31, 36, 2);
  g.fillStyle(p.lantern, 0.9);
  g.fillCircle(x - 46, y - 58, 4);
  g.fillCircle(x + 46, y - 58, 4);
}

function drawMossStoneBorder(
  scene: Scene,
  parent: Container,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  const g = graphics(scene, parent);
  const p = PIXEL_DOJO_PALETTE;
  g.lineStyle(2, p.moss, 0.62);
  g.strokeRoundedRect(x + 4, y + 4, width - 8, height - 8, 10);
  const stones = [
    [x + 18, y + 14], [x + width - 22, y + 14],
    [x + 16, y + height - 16], [x + width - 20, y + height - 16],
    [x + width / 2 - 18, y + height - 12],
  ] as const;
  for (const [stoneX, stoneY] of stones) {
    g.fillStyle(p.stone, 0.88);
    g.fillEllipse(stoneX, stoneY, 24, 12);
    g.fillStyle(p.parchment, 0.28);
    g.fillRect(stoneX - 6, stoneY - 2, 12, 2);
  }
}

function drawShojiBackdrop(scene: Scene, parent: Container) {
  const g = graphics(scene, parent);
  const p = PIXEL_DOJO_PALETTE;
  g.fillStyle(p.cedarDark, 1);
  g.fillRoundedRect(284, 48, 392, 72, 4);
  g.fillStyle(p.parchment, 1);
  g.fillRect(296, 58, 368, 52);
  g.lineStyle(2, p.cedar, 0.72);
  for (let x = 308; x < 664; x += 44) g.lineBetween(x, 58, x, 110);
  for (let y = 74; y < 110; y += 18) g.lineBetween(296, y, 664, y);
  g.fillStyle(p.vermilion, 0.64);
  g.fillRect(304, 54, 352, 3);
  g.fillStyle(p.cedar, 0.9);
  g.fillRect(304, 112, 352, 5);
}

function drawDirectoryScroll(scene: Scene, parent: Container, x: number, y: number) {
  const g = graphics(scene, parent);
  const p = PIXEL_DOJO_PALETTE;
  g.fillStyle(p.parchment, 1);
  g.fillRoundedRect(x - 94, y - 82, 188, 28, 5);
  g.fillStyle(p.cedar, 1);
  g.fillRect(x - 88, y - 58, 176, 3);
  g.fillStyle(p.vermilion, 1);
  g.fillCircle(x - 86, y - 68, 5);
  g.fillCircle(x + 86, y - 68, 5);
  g.fillStyle(p.cedarDark, 0.72);
  g.fillRect(x - 62, y - 72, 124, 3);
}

function drawRakedPath(
  scene: Scene,
  parent: Container,
  points: readonly { x: number; y: number }[],
) {
  const g = graphics(scene, parent);
  const p = PIXEL_DOJO_PALETTE;
  g.lineStyle(4, p.stone, 0.35);
  for (let i = 0; i < points.length - 1; i += 1) {
    const from = points[i];
    const to = points[i + 1];
    g.lineBetween(from.x, from.y, to.x, to.y);
    // Fine rake marks follow the path direction and add depth at screenshot
    // scale without introducing another texture dependency.
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const length = Math.max(1, Math.hypot(dx, dy));
    const nx = -dy / length;
    const ny = dx / length;
    for (let step = 12; step < length - 4; step += 14) {
      const cx = from.x + (dx * step) / length;
      const cy = from.y + (dy * step) / length;
      g.lineStyle(1, p.stone, 0.32);
      g.lineBetween(cx - nx * 5, cy - ny * 5, cx + nx * 5, cy + ny * 5);
    }
  }
  for (const point of points) {
    g.fillStyle(p.parchment, 1);
    g.fillRoundedRect(point.x - 10, point.y - 5, 20, 10, 4);
    g.fillStyle(p.stone, 0.45);
    g.fillRect(point.x - 6, point.y - 1, 12, 2);
  }
}

function drawKoiGarden(scene: Scene, parent: Container, x: number, y: number, width: number, height: number) {
  const g = graphics(scene, parent);
  const p = PIXEL_DOJO_PALETTE;
  g.fillStyle(p.water, 0.82);
  g.fillRoundedRect(x, y, width, height, 12);
  g.lineStyle(2, p.parchment, 0.35);
  g.strokeRoundedRect(x + 6, y + 6, width - 12, height - 12, 8);
  g.fillStyle(p.vermilion, 1);
  g.fillEllipse(x + width * 0.38, y + height * 0.46, 18, 8);
  g.fillStyle(p.lantern, 0.95);
  g.fillEllipse(x + width * 0.66, y + height * 0.62, 16, 7);
  g.fillStyle(p.parchment, 0.32);
  g.fillEllipse(x + width * 0.28, y + height * 0.28, 20, 8);
}

function drawFloorCushion(scene: Scene, parent: Container, x: number, y: number, active = false) {
  const g = graphics(scene, parent);
  const p = PIXEL_DOJO_PALETTE;
  g.fillStyle(p.indigoShadow, 0.18);
  g.fillEllipse(x, y + 5, 30, 8);
  g.fillStyle(active ? p.moss : p.cedar, 1);
  g.fillRoundedRect(x - 16, y - 7, 32, 16, 5);
  g.lineStyle(2, p.parchment, 0.24);
  g.strokeRoundedRect(x - 12, y - 4, 24, 10, 3);
}

function drawRaisedTatami(scene: Scene, parent: Container, x: number, y: number, width: number, height: number) {
  const g = graphics(scene, parent);
  const p = PIXEL_DOJO_PALETTE;
  g.fillStyle(p.indigoShadow, 0.2);
  g.fillRoundedRect(x + 8, y + 10, width, height, 10);
  g.fillStyle(p.parchment, 1);
  g.fillRoundedRect(x, y, width, height, 8);
  g.lineStyle(3, p.moss, 0.62);
  g.strokeRoundedRect(x + 8, y + 8, width - 16, height - 16, 5);
  for (let xx = x + 24; xx < x + width - 12; xx += 32) g.lineBetween(xx, y + 12, xx, y + height - 12);
}

function drawSubmissionDisplay(scene: Scene, parent: Container, x: number, y: number) {
  const g = graphics(scene, parent);
  const p = PIXEL_DOJO_PALETTE;
  g.fillStyle(p.cedarDark, 1);
  g.fillRoundedRect(x - 154, y - 52, 308, 104, 6);
  g.fillStyle(p.indigoShadow, 1);
  g.fillRect(x - 142, y - 40, 284, 80);
  g.fillStyle(p.water, 0.7);
  g.fillRect(x - 112, y - 20, 58, 18);
  g.fillStyle(p.moss, 0.7);
  g.fillRect(x - 42, y - 20, 58, 18);
  g.fillStyle(p.lantern, 0.78);
  g.fillRect(x + 28, y - 20, 58, 18);
  g.fillStyle(p.parchment, 0.4);
  g.fillRect(x - 112, y + 10, 198, 4);
  g.fillRect(x - 112, y + 22, 152, 4);
}

function drawSymmetricLanterns(scene: Scene, parent: Container, y: number) {
  drawStoneLantern(scene, parent, 286, y);
  drawStoneLantern(scene, parent, 674, y);
}

function drawReviewStatusMarkers(scene: Scene, parent: Container) {
  const p = PIXEL_DOJO_PALETTE;
  const markerGraphics = graphics(scene, parent).setDepth(OFFICE_ZONE_DEPTHS.labels);
  const labels = [
    text(scene, parent, 324, 478, "", 8, "#f5ead4"),
    text(scene, parent, 440, 478, "", 8, "#f5ead4"),
    text(scene, parent, 556, 478, "", 8, "#f5ead4"),
    text(scene, parent, 672, 478, "", 8, "#f5ead4"),
  ].map((label) => label.setDepth(OFFICE_ZONE_DEPTHS.labels));
  const toneColors = {
    lantern: p.lantern,
    moss: p.moss,
    vermilion: p.vermilion,
    water: p.water,
  } as const;
  const render = (snapshot: OfficeZoneRuntimeSnapshot) => {
    markerGraphics.clear();
    buildReviewStatusMarkers(snapshot.dataState, snapshot.review.teacherMetrics).forEach((marker, index) => {
      const x = 278 + index * 116;
      markerGraphics.fillStyle(p.indigoShadow, 0.9);
      markerGraphics.fillRoundedRect(x, 458, 94, 32, 5);
      markerGraphics.fillStyle(toneColors[marker.tone], 0.95);
      markerGraphics.fillRect(x + 7, 465, 5, 18);
      labels[index].setText(`${marker.label} ${marker.value}`);
      labels[index].setPosition(x + 53, 474);
    });
  };
  render(getOfficeRuntime(scene));
  onOfficeRuntimeChanged(scene, render);
}

function drawDojoLobby(scene: Scene, sx: number, sy: number) {
  const layout = buildLobbyLayout(960, 540);
  const p = PIXEL_DOJO_PALETTE;
  drawDojoRoomShell(scene, sx, sy);

  const garden = layer(scene, OFFICE_ZONE_DEPTHS.floor + 1, sx, sy);
  const gg = graphics(scene, garden);
  gg.fillStyle(p.moss, 0.2);
  gg.fillRoundedRect(54, 154, 258, 232, 12);
  gg.fillStyle(p.stone, 0.2);
  gg.fillRoundedRect(662, 154, 242, 236, 12);
  drawMossStoneBorder(scene, garden, 54, 154, 258, 232);
  drawMossStoneBorder(scene, garden, 662, 154, 242, 236);
  drawBambooGarden(scene, garden, 94, 362, 1);
  drawBambooGarden(scene, garden, 862, 362, 1);
  drawStoneLantern(scene, garden, 82, 442);
  drawStoneLantern(scene, garden, 878, 442);
  drawLanternGlow(scene, garden, 82, 442);
  drawLanternGlow(scene, garden, 878, 442);
  drawRakedPath(scene, garden, [
    { x: 480, y: 468 }, { x: 480, y: 438 }, { x: 480, y: 408 },
    { x: 480, y: 378 }, { x: 480, y: 348 }, { x: 480, y: 318 },
  ]);
  drawCedarEntryGate(scene, garden, 480, 496);

  const wall = layer(scene, OFFICE_ZONE_DEPTHS.fixtures, sx, sy);
  const wg = graphics(scene, wall);
  drawShojiBackdrop(scene, wall);
  text(scene, wall, 480, 78, "静心代码道场", 18, "#3b2417");
  text(scene, wall, 480, 100, "ENTER · FOCUS · COLLABORATE · REVIEW", 7, "#6b7f45");

  const dashboardMetricsFromRegistry =
    (scene.game.registry.get("world-dashboard") as LobbyDashboardMetrics | undefined) ??
    { currentDay: 1, onlineCount: 0 };
  const initialRuntime = getOfficeRuntime(scene);
  const dashboardMetrics = {
    ...dashboardMetricsFromRegistry,
    currentDay: initialRuntime.currentDay,
    onlineCount: initialRuntime.onlineCount,
    dataState: initialRuntime.dataState,
  };
  const cards = buildLobbyDashboardCards(dashboardMetrics);
  const dashboardValueLabels = new Map<string, ReturnType<typeof text>>();
  for (const card of cards) {
    wg.fillStyle(p.cedarDark, 1);
    wg.fillRoundedRect(card.x, 132, 132, 50, 4);
    wg.fillStyle(card.key === "today" ? p.water : card.key === "online" ? p.moss : p.lantern, 1);
    wg.fillRect(card.x + 8, 140, 4, 34);
    text(scene, wall, card.x + 70, 148, card.title, 8, "#e8d8b8");
    const valueLabel = text(scene, wall, card.x + 70, 166, card.value, 10, "#f5ead4");
    dashboardValueLabels.set(card.key, valueLabel);
    if (card.realtime) {
      scene.time.addEvent({ delay: 1000, loop: true, callback: () => valueLabel.setText(formatLobbyClock()) });
    }
  }
  const onDashboardChanged = (metrics: LobbyDashboardMetrics) => {
    for (const card of buildLobbyDashboardCards(metrics)) {
      if (!card.realtime) dashboardValueLabels.get(card.key)?.setText(card.value);
    }
  };
  const onRuntimeChanged = (snapshot: OfficeZoneRuntimeSnapshot) => onDashboardChanged({
    currentDay: snapshot.currentDay,
    onlineCount: snapshot.onlineCount,
    dataState: snapshot.dataState,
  });
  scene.game.registry.events.on("world-dashboard-changed", onDashboardChanged);
  scene.game.registry.events.on("office-zone-runtime-changed", onRuntimeChanged);
  scene.events.once("shutdown", () => {
    scene.game.registry.events.off("world-dashboard-changed", onDashboardChanged);
    scene.game.registry.events.off("office-zone-runtime-changed", onRuntimeChanged);
  });

  const reception = layer(scene, officeFootDepth(layout.zones.reception.y + layout.zones.reception.height - 6), sx, sy);
  const rg = graphics(scene, reception);
  rg.fillStyle(p.indigoShadow, 0.18);
  rg.fillRoundedRect(342, 226, 276, 36, 8);
  rg.fillStyle(p.cedarDark, 1);
  rg.fillRoundedRect(342, 194, 276, 58, 5);
  rg.fillStyle(p.cedar, 1);
  rg.fillRect(342, 194, 276, 12);
  rg.fillStyle(p.parchment, 1);
  rg.fillRect(378, 214, 204, 8);
  rg.fillStyle(p.vermilion, 1);
  rg.fillCircle(480, 240, 18);
  text(scene, reception, 480, 240, "道", 15, "#e8d8b8");
  text(scene, reception, 480, 266, "WELCOME DESK", 9, "#3b2417");

  const portals = layer(scene, officeFootDepth(390), sx, sy);
  const pg = graphics(scene, portals);
  pg.fillStyle(p.cedarDark, 1);
  pg.fillRoundedRect(678, 198, 210, 160, 6);
  drawDirectoryScroll(scene, portals, 783, 236);
  text(scene, portals, 783, 214, "道场导览", 12, "#e8d8b8");
  const entries = [
    { y: 232, label: "工位区", color: p.water },
    { y: 274, label: "协作室", color: p.moss },
    { y: 316, label: "评审区", color: p.lantern },
  ];
  for (const entry of entries) {
    pg.fillStyle(p.cedar, 1);
    pg.fillRoundedRect(690, entry.y, 186, 30, 4);
    pg.fillStyle(entry.color, 1);
    pg.fillRect(698, entry.y + 7, 6, 16);
    text(scene, portals, 778, entry.y + 15, entry.label, 9, "#f5ead4");
    text(scene, portals, 856, entry.y + 15, "→", 12, `#${entry.color.toString(16).padStart(6, "0")}`);
  }
}

function drawLobby(scene: Scene, sx: number, sy: number) {
  const layout = buildLobbyLayout(960, 540);
  drawRoomShell(scene, sx, sy, 0xd6c3ad, 0x475569);

  const wall = layer(scene, OFFICE_ZONE_DEPTHS.fixtures, sx, sy);
  const wg = graphics(scene, wall);
  const wallTop = layout.hudSafeAreas.top + 4;
  wg.fillStyle(0x172033, 1);
  wg.fillRoundedRect(76, wallTop, 250, 56, 4);
  wg.fillStyle(0x334155, 1);
  wg.fillRect(84, wallTop + 8, 234, 40);
  text(scene, wall, 201, wallTop + 22, "AGENT STUDIO", 18, "#f8fafc");
  text(scene, wall, 201, wallTop + 41, "TEACHING OPERATIONS", 8, "#93c5fd");

  const dashboardMetricsFromRegistry =
    (scene.game.registry.get("world-dashboard") as LobbyDashboardMetrics | undefined) ??
    { currentDay: 1, onlineCount: 0 };
  const initialRuntime = getOfficeRuntime(scene);
  const dashboardMetrics = {
    ...dashboardMetricsFromRegistry,
    currentDay: initialRuntime.currentDay,
    onlineCount: initialRuntime.onlineCount,
    dataState: initialRuntime.dataState,
  };
  const cards = buildLobbyDashboardCards(dashboardMetrics);
  const dashboardValueLabels = new Map<string, ReturnType<typeof text>>();
  for (const card of cards) {
    wg.fillStyle(0x1e293b, 1);
    wg.fillRoundedRect(card.x, wallTop, 132, 56, 4);
    wg.fillStyle(card.color, 1);
    wg.fillRect(card.x + 8, wallTop + 8, 4, 40);
    text(scene, wall, card.x + 70, wallTop + 18, card.title, 9, "#94a3b8");
    const valueLabel = text(scene, wall, card.x + 70, wallTop + 37, card.value, 11);
    dashboardValueLabels.set(card.key, valueLabel);
    if (card.realtime) {
      scene.time.addEvent({
        delay: 1000,
        loop: true,
        callback: () => valueLabel.setText(formatLobbyClock()),
      });
    }
  }

  const onDashboardChanged = (metrics: LobbyDashboardMetrics) => {
    for (const card of buildLobbyDashboardCards(metrics)) {
      if (!card.realtime) dashboardValueLabels.get(card.key)?.setText(card.value);
    }
  };
  const onRuntimeChanged = (snapshot: OfficeZoneRuntimeSnapshot) => {
    onDashboardChanged({
      currentDay: snapshot.currentDay,
      onlineCount: snapshot.onlineCount,
      dataState: snapshot.dataState,
    });
  };
  scene.game.registry.events.on("world-dashboard-changed", onDashboardChanged);
  scene.game.registry.events.on("office-zone-runtime-changed", onRuntimeChanged);
  scene.events.once("shutdown", () => {
    scene.game.registry.events.off("world-dashboard-changed", onDashboardChanged);
    scene.game.registry.events.off("office-zone-runtime-changed", onRuntimeChanged);
  });

  const floor = layer(scene, OFFICE_ZONE_DEPTHS.floor + 1, sx, sy);
  const fg = graphics(scene, floor);
  fg.fillStyle(0x9a6b3d, 0.42);
  fg.fillRoundedRect(330, 266, 300, 154, 18);
  fg.lineStyle(3, 0x6b4423, 0.5);
  fg.strokeRoundedRect(338, 274, 284, 138, 14);
  fg.fillStyle(0x334155, 0.18);
  fg.fillCircle(480, 344, 52);
  fg.lineStyle(5, 0xf8fafc, 0.2);
  fg.lineBetween(446, 326, 514, 362);
  fg.lineBetween(514, 326, 446, 362);

  const waiting = layer(scene, officeFootDepth(350), sx, sy);
  const lg = graphics(scene, waiting);
  const waitingRect = layout.zones.waiting;
  lg.fillStyle(0x0f172a, 0.16);
  lg.fillRoundedRect(70, 246, 224, 56, 12);
  lg.fillStyle(0x7c5c42, 0.35);
  lg.fillRoundedRect(waitingRect.x, waitingRect.y, waitingRect.width, waitingRect.height, 8);
  lg.fillStyle(0x374151, 1);
  lg.fillRoundedRect(76, 206, 212, 86, 10);
  lg.fillStyle(0x64748b, 1);
  lg.fillRoundedRect(84, 190, 196, 62, 10);
  lg.fillStyle(0x94a3b8, 1);
  lg.fillRect(94, 204, 82, 38);
  lg.fillRect(188, 204, 82, 38);
  lg.fillStyle(0x6b3f1f, 1);
  lg.fillRoundedRect(118, 304, 128, 42, 5);
  lg.fillStyle(0xa16207, 1);
  lg.fillRect(126, 304, 112, 8);
  lg.fillStyle(0xf8fafc, 1);
  lg.fillRect(148, 314, 34, 20);
  lg.fillStyle(0x38bdf8, 1);
  lg.fillRect(196, 316, 22, 16);
  lg.fillStyle(0xffffff, 0.55);
  lg.fillRect(200, 319, 12, 2);
  lg.fillRect(200, 324, 8, 2);
  text(scene, waiting, 183, 368, "WAITING LOUNGE", 10, "#334155");
  drawPlant(scene, waiting, 76, 374);
  drawPlant(scene, waiting, 288, 374);

  const receptionRect = layout.zones.reception;
  const receptionBack = layer(scene, officeFootDepth(170), sx, sy);
  const rb = graphics(scene, receptionBack);
  rb.fillStyle(0x0f172a, 0.18);
  rb.fillRoundedRect(receptionRect.x + 22, receptionRect.y + 28, receptionRect.width - 44, 28, 8);
  rb.fillStyle(0x1e293b, 1);
  rb.fillRect(receptionRect.x + 44, receptionRect.y, 76, 42);
  rb.fillRect(receptionRect.x + 156, receptionRect.y, 76, 42);
  rb.fillStyle(0x38bdf8, 0.9);
  rb.fillRect(receptionRect.x + 50, receptionRect.y + 6, 64, 30);
  rb.fillStyle(0x22c55e, 0.9);
  rb.fillRect(receptionRect.x + 162, receptionRect.y + 6, 64, 30);
  rb.fillStyle(0x0f172a, 0.82);
  rb.fillRect(receptionRect.x + 78, receptionRect.y + 38, 34, 4);
  rb.fillRect(receptionRect.x + 170, receptionRect.y + 38, 34, 4);
  rb.lineStyle(2, 0x334155, 0.8);
  rb.lineBetween(receptionRect.x + 94, receptionRect.y + 42, receptionRect.x + 126, receptionRect.y + 56);
  rb.lineBetween(receptionRect.x + 186, receptionRect.y + 42, receptionRect.x + 160, receptionRect.y + 56);

  const reception = layer(scene, officeFootDepth(receptionRect.y + receptionRect.height - 6), sx, sy);
  const rg = graphics(scene, reception);
  rg.fillStyle(0x4b2d19, 1);
  rg.fillRoundedRect(receptionRect.x + 8, receptionRect.y + 34, receptionRect.width - 16, 86, 5);
  rg.fillStyle(0x8b4a20, 1);
  rg.fillRect(receptionRect.x + 18, receptionRect.y + 42, receptionRect.width - 36, 68);
  rg.fillStyle(0xb66a2c, 1);
  rg.fillRect(receptionRect.x, receptionRect.y + 30, receptionRect.width, 14);
  rg.fillStyle(0xe2e8f0, 1);
  rg.fillRect(receptionRect.x + 72, receptionRect.y + 50, 132, 8);
  rg.fillStyle(0xf8fafc, 1);
  rg.fillRect(receptionRect.x + 30, receptionRect.y + 52, 30, 20);
  rg.fillStyle(0x94a3b8, 0.72);
  rg.fillRect(receptionRect.x + 35, receptionRect.y + 57, 20, 2);
  rg.fillRect(receptionRect.x + 35, receptionRect.y + 63, 14, 2);
  rg.fillStyle(0xf59e0b, 1);
  rg.fillCircle(receptionRect.x + receptionRect.width / 2, receptionRect.y + 82, 18);
  text(scene, reception, receptionRect.x + receptionRect.width / 2, receptionRect.y + 82, "A", 15, "#111827");
  text(scene, reception, receptionRect.x + receptionRect.width / 2, receptionRect.y + 106, "WELCOME DESK", 10);

  const portals = layer(scene, officeFootDepth(390), sx, sy);
  const pg = graphics(scene, portals);
  const portalRect = layout.zones.wayfinding;
  pg.fillStyle(0x172033, 1);
  pg.fillRoundedRect(portalRect.x, portalRect.y, portalRect.width, portalRect.height, 8);
  text(scene, portals, portalRect.x + portalRect.width / 2, portalRect.y + 19, "STUDIO DIRECTORY", 12);
  const entries = [
    { y: 198, label: "WORKSTATIONS", color: 0x38bdf8 },
    { y: 258, label: "COLLAB ROOM", color: 0xf59e0b },
    { y: 318, label: "REVIEW STATION", color: 0x22c55e },
  ];
  for (const entry of entries) {
    pg.fillStyle(0x334155, 1);
    pg.fillRoundedRect(678, entry.y, 210, 46, 4);
    pg.fillStyle(entry.color, 1);
    pg.fillRect(686, entry.y + 8, 6, 30);
    pg.fillStyle(0x0f172a, 1);
    pg.fillRect(704, entry.y + 8, 32, 30);
    pg.fillStyle(entry.color, 0.75);
    pg.fillRect(710, entry.y + 14, 20, 18);
    text(scene, portals, 810, entry.y + 23, entry.label, 10);
    text(scene, portals, 868, entry.y + 23, "→", 12, `#${entry.color.toString(16).padStart(6, "0")}`);
  }
  drawPlant(scene, portals, 676, 410);
  drawPlant(scene, portals, 890, 410);

}

function drawChair(scene: Scene, parent: Container, x: number, y: number, color: number) {
  const g = graphics(scene, parent);
  g.fillStyle(0x1f2937, 1);
  g.fillRoundedRect(x - 22, y - 20, 44, 38, 8);
  g.fillStyle(color, 1);
  g.fillRoundedRect(x - 17, y - 16, 34, 26, 6);
  g.fillStyle(0x111827, 1);
  g.fillRect(x - 3, y + 16, 6, 14);
  g.fillRect(x - 16, y + 27, 32, 4);
}

function drawCollaborationHelpStatus(scene: Scene, parent: Container) {
  const p = PIXEL_DOJO_PALETTE;
  const badge = graphics(scene, parent);
  const label = text(scene, parent, 126, 430, "求助台待命", 9, "#f5ead4");
  const toneColors = {
    water: p.water,
    lantern: p.lantern,
    moss: p.moss,
    vermilion: p.vermilion,
  } as const;
  const stateFromRegistry = () => (
    scene.game.registry.get("office-help-state") as CollaborationHelpState | undefined
  ) ?? "none";
  const render = (state: CollaborationHelpState) => {
    const marker = buildCollaborationHelpMarker(state);
    badge.clear();
    scene.tweens.killTweensOf(badge);
    badge.fillStyle(p.indigoShadow, 0.88);
    badge.fillRoundedRect(48, 402, 156, 42, 6);
    badge.fillStyle(toneColors[marker.tone], 1);
    badge.fillRect(58, 412, 6, 22);
    badge.fillStyle(toneColors[marker.tone], marker.pulse ? 0.24 : 0.12);
    badge.fillCircle(78, 423, marker.pulse ? 13 : 10);
    badge.fillStyle(p.parchment, 0.7);
    badge.fillRect(73, 418, 10, 2);
    badge.fillRect(73, 423, 7, 2);
    label.setText(marker.label);
    if (marker.pulse) {
      scene.tweens.add({
        targets: badge,
        alpha: { from: 0.7, to: 1 },
        duration: 700,
        yoyo: true,
        repeat: -1,
        ease: "Sine.easeInOut",
      });
    } else {
      badge.setAlpha(1);
    }
  };
  render(stateFromRegistry());
  const onHelpChanged = (state: CollaborationHelpState) => render(state);
  scene.game.registry.events.on("office-help-state-changed", onHelpChanged);
  scene.events.once("shutdown", () => {
    scene.game.registry.events.off("office-help-state-changed", onHelpChanged);
  });
}

function drawCollabRoom(scene: Scene, sx: number, sy: number) {
  const layout = buildCollabRoomLayout(960, 540);
  drawDojoRoomShell(scene, sx, sy);

  const wall = layer(scene, OFFICE_ZONE_DEPTHS.fixtures, sx, sy);
  const wg = graphics(scene, wall);
  drawCollaborationHelpStatus(scene, wall);
  wg.fillStyle(0x334155, 1);
  wg.fillRoundedRect(layout.whiteboardRect.x - 8, layout.whiteboardRect.y - 8, layout.whiteboardRect.width + 16, layout.whiteboardRect.height + 16, 5);
  wg.fillStyle(0xf8fafc, 1);
  wg.fillRect(layout.whiteboardRect.x, layout.whiteboardRect.y, layout.whiteboardRect.width, layout.whiteboardRect.height);
  text(scene, wall, 480, layout.whiteboardRect.y + 14, "SPRINT COLLABORATION", 13, "#1e293b");
  const columns = [0x38bdf8, 0xf59e0b, 0x22c55e];
  ["BACKLOG", "DOING", "DONE"].forEach((label, index) => {
    text(scene, wall, 367 + index * 102, layout.whiteboardRect.y + 31, label, 7, "#475569");
  });
  for (let col = 0; col < 3; col += 1) {
    for (let row = 0; row < 2; row += 1) {
      wg.fillStyle(columns[col], 0.88);
      wg.fillRoundedRect(326 + col * 102, layout.whiteboardRect.y + 38 + row * 15, 82, 10, 2);
    }
  }
  wg.fillStyle(0x1e293b, 1);
  wg.fillRoundedRect(700, layout.hudSafeAreas.top + 8, 188, 70, 5);
  text(scene, wall, 794, layout.hudSafeAreas.top + 24, "CONSENSUS", 10, "#94a3b8");
  const consensusGraphics = graphics(scene, wall);
  const consensusCount = text(scene, wall, 794, layout.hudSafeAreas.top + 64, "0 / 6 LIVE", 8, "#cbd5e1");
  const renderConsensus = (snapshot: OfficeZoneRuntimeSnapshot) => {
    consensusGraphics.clear();
    const participantCount = Math.min(snapshot.collaboration.participantCount, 6);
    for (let i = 0; i < 6; i += 1) {
      const connected = i < participantCount;
      consensusGraphics.fillStyle(
        snapshot.dataState === "degraded"
          ? 0x64748b
          : connected ? 0x22c55e : 0x475569,
        connected ? 1 : 0.72,
      );
      consensusGraphics.fillRoundedRect(724 + i * 24, layout.hudSafeAreas.top + 38, 16, 16, 2);
      if (connected && i < snapshot.collaboration.activeCount) {
        consensusGraphics.fillStyle(0x93c5fd, 0.9);
        consensusGraphics.fillRect(728 + i * 24, layout.hudSafeAreas.top + 42, 8, 8);
      }
    }
    consensusCount.setText(
      snapshot.dataState === "degraded"
        ? "STATUS UNAVAILABLE"
        : `${snapshot.collaboration.participantCount} / 6 LIVE`,
    );
    consensusCount.setColor(snapshot.dataState === "degraded" ? "#fbbf24" : "#cbd5e1");
  };
  renderConsensus(getOfficeRuntime(scene));
  onOfficeRuntimeChanged(scene, renderConsensus);

  const rug = layer(scene, OFFICE_ZONE_DEPTHS.floor + 1, sx, sy);
  const rugGraphics = graphics(scene, rug);
  rugGraphics.fillStyle(PIXEL_DOJO_PALETTE.moss, 0.14);
  rugGraphics.fillRoundedRect(268, 142, 392, 300, 22);
  rugGraphics.lineStyle(3, PIXEL_DOJO_PALETTE.moss, 0.35);
  rugGraphics.strokeRoundedRect(278, 152, 372, 280, 18);
  drawKoiGarden(scene, rug, 704, 388, 178, 72);

  const back = layer(scene, officeFootDepth(244), sx, sy);
  layout.seats.filter((seat) => seat.row === "back").forEach((seat) => drawFloorCushion(scene, back, seat.x, seat.y + 16));

  const table = layer(scene, officeFootDepth(356), sx, sy);
  const tg = graphics(scene, table);
  tg.fillStyle(0x0f172a, 0.18);
  tg.fillEllipse(480, 326, 316, 132);
  tg.fillStyle(PIXEL_DOJO_PALETTE.cedarDark, 1);
  tg.fillEllipse(480, 296, 292, 150);
  tg.fillStyle(PIXEL_DOJO_PALETTE.cedar, 1);
  tg.fillEllipse(480, 282, 292, 142);
  tg.lineStyle(5, PIXEL_DOJO_PALETTE.lantern, 0.9);
  tg.strokeEllipse(480, 282, 270, 122);
  tg.fillStyle(PIXEL_DOJO_PALETTE.indigoShadow, 1);
  tg.fillRoundedRect(432, 252, 96, 54, 5);
  tg.fillStyle(PIXEL_DOJO_PALETTE.water, 1);
  tg.fillRect(440, 260, 80, 38);
  tg.fillStyle(PIXEL_DOJO_PALETTE.parchment, 0.66);
  tg.fillRect(446, 266, 30, 3);
  tg.fillRect(446, 273, 52, 3);
  tg.fillRect(446, 280, 40, 3);
  tg.fillStyle(PIXEL_DOJO_PALETTE.parchment, 1);
  tg.fillRect(366, 264, 42, 30);
  tg.fillRect(552, 264, 42, 30);
  tg.fillStyle(PIXEL_DOJO_PALETTE.vermilion, 1);
  tg.fillCircle(480, 330, 8);
  tg.lineStyle(2, 0x334155, 0.7);
  tg.lineBetween(480, 306, 480, 322);

  const front = layer(scene, officeFootDepth(426), sx, sy);
  layout.seats.filter((seat) => seat.row === "front").forEach((seat) => drawFloorCushion(scene, front, seat.x, seat.y, true));
  const fg = graphics(scene, front);
  fg.fillStyle(PIXEL_DOJO_PALETTE.cedarDark, 1);
  fg.fillEllipse(480, 326, 270, 58);
  text(scene, front, 480, 347, "TEAM SYNC", 10);

  const materials = layer(scene, officeFootDepth(390), sx, sy);
  const mg = graphics(scene, materials);
  mg.fillStyle(PIXEL_DOJO_PALETTE.cedarDark, 1);
  mg.fillRoundedRect(704, 142, 178, 222, 6);
  mg.fillStyle(PIXEL_DOJO_PALETTE.cedar, 1);
  mg.fillRect(716, 160, 154, 188);
  for (let row = 0; row < 4; row += 1) {
    mg.fillStyle(row % 2 === 0 ? PIXEL_DOJO_PALETTE.lantern : PIXEL_DOJO_PALETTE.water, 1);
    mg.fillRect(730, 178 + row * 40, 54, 26);
    mg.fillStyle(PIXEL_DOJO_PALETTE.parchment, 1);
    mg.fillRect(796, 178 + row * 40, 58, 26);
  }
  text(scene, materials, 793, 378, "MATERIALS", 10, "#334155");
  drawPlant(scene, materials, 692, 430);
  drawPlant(scene, materials, 894, 430);
}

function drawReviewStation(scene: Scene, sx: number, sy: number) {
  const layout = buildReviewStationLayout(960, 540);
  drawDojoRoomShell(scene, sx, sy);

  const aisle = layer(scene, OFFICE_ZONE_DEPTHS.floor + 1, sx, sy);
  const ag = graphics(scene, aisle);
  const aisleBottom = layout.hudSafeArea.y + layout.hudSafeArea.height;
  drawRaisedTatami(scene, aisle, 300, 164, 360, aisleBottom - 164);
  ag.fillStyle(PIXEL_DOJO_PALETTE.indigoShadow, 0.22);
  ag.fillRect(438, 164, 84, aisleBottom - 164);
  ag.lineStyle(2, PIXEL_DOJO_PALETTE.lantern, 0.3);
  ag.strokeRect(446, 164, 68, aisleBottom - 164);
  ag.fillStyle(PIXEL_DOJO_PALETTE.lantern, 0.16);
  ag.fillCircle(layout.presentationSpot.x, layout.presentationSpot.y, 34);
  drawSymmetricLanterns(scene, aisle, 466);

  const screen = layer(scene, OFFICE_ZONE_DEPTHS.fixtures, sx, sy);
  const sg = graphics(scene, screen);
  drawReviewStatusMarkers(scene, screen);
  sg.fillStyle(PIXEL_DOJO_PALETTE.cedarDark, 1);
  const screenTop = layout.hudSafeAreas.top + 8;
  sg.fillRoundedRect(326, screenTop, 308, 104, 6);
  sg.fillStyle(PIXEL_DOJO_PALETTE.indigoShadow, 1);
  sg.fillRect(338, screenTop + 12, 284, 80);
  text(scene, screen, 480, screenTop + 22, "REVIEW CONTROL", 13);
  const statGraphics = graphics(scene, screen);
  const statValues = [360, 426, 492, 558].map((x) =>
    text(scene, screen, x + 26, screenTop + 50, "--", 13, "#0f172a"),
  );
  const statLabels = [360, 426, 492, 558].map((x) =>
    text(scene, screen, x + 26, screenTop + 80, "WAITING", 7, "#cbd5e1"),
  );
  const reviewToneColors = {
    blue: PIXEL_DOJO_PALETTE.water,
    amber: PIXEL_DOJO_PALETTE.lantern,
    green: PIXEL_DOJO_PALETTE.moss,
    red: PIXEL_DOJO_PALETTE.vermilion,
    slate: PIXEL_DOJO_PALETTE.stone,
  } as const;
  const renderReviewStatus = (snapshot: OfficeZoneRuntimeSnapshot) => {
    statGraphics.clear();
    buildReviewRuntimeCards(snapshot).forEach((stat, index) => {
      const x = [360, 426, 492, 558][index];
      statGraphics.fillStyle(reviewToneColors[stat.tone], 1);
      statGraphics.fillRoundedRect(x, screenTop + 38, 52, 30, 3);
      statGraphics.fillStyle(0xffffff, 0.24);
      statGraphics.fillRect(x + 4, screenTop + 42, 44, 2);
      statValues[index].setText(stat.value);
      statLabels[index].setText(stat.label);
    });
  };
  renderReviewStatus(getOfficeRuntime(scene));
  onOfficeRuntimeChanged(scene, renderReviewStatus);

  const waiting = layer(scene, officeFootDepth(180), sx, sy);
  const wg = graphics(scene, waiting);
  for (const sideX of [72, 706]) {
    wg.fillStyle(0x0f172a, 0.14);
    wg.fillRoundedRect(sideX + 6, 186, 182, 212, 7);
    wg.fillStyle(0x334155, 1);
    wg.fillRoundedRect(sideX, 178, 182, 212, 7);
    text(scene, waiting, sideX + 91, 198, sideX < 400 ? "WAITING A" : "WAITING B", 10);
    for (let row = 0; row < 2; row += 1) {
      const seatY = 224 + row * 74;
      wg.fillStyle(0x475569, 1);
      wg.fillRoundedRect(sideX + 20, seatY, 142, 44, 5);
      wg.fillStyle(0x64748b, 1);
      wg.fillRoundedRect(sideX + 28, seatY + 8, 126, 26, 4);
      wg.fillStyle(0x94a3b8, 0.44);
      wg.fillRect(sideX + 32, seatY + 10, 118, 2);
    }
  }

  const deskBack = layer(scene, officeFootDepth(170), sx, sy);
  const dg = graphics(scene, deskBack);
  dg.fillStyle(PIXEL_DOJO_PALETTE.indigoShadow, 0.18);
  dg.fillRoundedRect(352, 198, 272, 126, 8);
  dg.fillStyle(PIXEL_DOJO_PALETTE.cedarDark, 1);
  dg.fillRoundedRect(344, 184, 272, 126, 8);
  for (let i = 0; i < 3; i += 1) {
    dg.fillStyle(PIXEL_DOJO_PALETTE.indigoShadow, 1);
    dg.fillRect(372 + i * 76, 174, 62, 50);
    dg.fillStyle(i === 1 ? PIXEL_DOJO_PALETTE.lantern : PIXEL_DOJO_PALETTE.water, 0.92);
    dg.fillRect(378 + i * 76, 180, 50, 36);
    dg.fillStyle(PIXEL_DOJO_PALETTE.parchment, 0.42);
    dg.fillRect(383 + i * 76, 185, 26, 2);
    dg.fillRect(383 + i * 76, 191, 36, 2);
  }
  const deskFront = layer(scene, officeFootDepth(330), sx, sy);
  const fg = graphics(scene, deskFront);
  fg.fillStyle(PIXEL_DOJO_PALETTE.cedarDark, 1);
  fg.fillRect(356, 226, 248, 82);
  fg.fillStyle(PIXEL_DOJO_PALETTE.cedar, 1);
  fg.fillRect(344, 218, 272, 18);
  fg.fillStyle(PIXEL_DOJO_PALETTE.parchment, 1);
  fg.fillRect(390, 244, 54, 30);
  fg.fillRect(516, 244, 54, 30);
  fg.fillStyle(PIXEL_DOJO_PALETTE.stone, 0.65);
  fg.fillRect(397, 251, 34, 2);
  fg.fillRect(397, 258, 26, 2);
  fg.fillRect(523, 251, 34, 2);
  fg.fillRect(523, 258, 26, 2);
  fg.fillStyle(PIXEL_DOJO_PALETTE.vermilion, 1);
  fg.fillCircle(480, 258, 14);
  text(scene, deskFront, 480, 258, "判", 11, "#ffffff");
  fg.fillStyle(PIXEL_DOJO_PALETTE.cedarDark, 1);
  fg.fillRect(356, 286, 248, 38);
  fg.fillStyle(PIXEL_DOJO_PALETTE.cedar, 1);
  fg.fillRect(368, 294, 224, 22);
  text(scene, deskFront, 480, 306, "DECISION DESK", 11);

  const qa = layer(scene, officeFootDepth(452), sx, sy);
  const qg = graphics(scene, qa);
  qg.fillStyle(PIXEL_DOJO_PALETTE.cedarDark, 1);
  qg.fillRoundedRect(692, 392, 192, 72, 6);
  qg.fillStyle(PIXEL_DOJO_PALETTE.water, 1);
  qg.fillRect(710, 404, 72, 42);
  qg.fillStyle(PIXEL_DOJO_PALETTE.stone, 1);
  qg.fillRect(794, 404, 72, 42);
  text(scene, qa, 788, 462, "QUALITY EVIDENCE", 9, "#334155");
  drawPlant(scene, qa, 674, 466);
  drawPlant(scene, qa, 902, 466);
}

function drawAgentLab(scene: Scene, sx: number, sy: number) {
  const p = PIXEL_DOJO_PALETTE;
  drawRoomShell(scene, sx, sy, p.cedarDark, p.bamboo);

  const floor = layer(scene, OFFICE_ZONE_DEPTHS.floor, sx, sy);
  const fg = graphics(scene, floor);
  fg.fillStyle(0x5a3826, 1);
  fg.fillRect(34, 136, 892, 366);
  fg.fillStyle(p.parchment, 0.9);
  fg.fillRect(452, 136, 56, 366);
  fg.fillRect(34, 298, 892, 32);
  fg.fillStyle(p.stone, 0.2);
  fg.fillRect(452, 136, 4, 366);
  fg.fillRect(504, 136, 4, 366);
  fg.fillRect(34, 298, 892, 4);
  fg.fillRect(34, 326, 892, 4);

  const fixtures = layer(scene, OFFICE_ZONE_DEPTHS.fixtures, sx, sy);
  const g = graphics(scene, fixtures);
  const stations = [
    { x: 54, y: 154, width: 390, height: 134, color: p.water, title: "实验室接待台", subtitle: "ENTRY / STATUS" },
    { x: 516, y: 154, width: 390, height: 134, color: p.bamboo, title: "多 Agent 工位", subtitle: "EXPLORE / BUILD" },
    { x: 54, y: 340, width: 390, height: 134, color: p.moss, title: "协作记忆台", subtitle: "MEMORY / EVIDENCE" },
    { x: 516, y: 340, width: 390, height: 134, color: p.vermilion, title: "评测发布台", subtitle: "EVALUATE / RELEASE" },
  ];
  for (const station of stations) {
    g.fillStyle(p.indigoShadow, 0.22);
    g.fillRoundedRect(station.x + 6, station.y + 7, station.width, station.height, 8);
    g.fillStyle(station.color, 0.16);
    g.fillRoundedRect(station.x, station.y, station.width, station.height, 8);
    g.lineStyle(2, station.color, 0.75);
    g.strokeRoundedRect(station.x, station.y, station.width, station.height, 8);
    text(scene, fixtures, station.x + 18, station.y + 17, station.title, 13, "#f8fafc").setOrigin(0, 0.5);
    text(scene, fixtures, station.x + 18, station.y + 36, station.subtitle, 9, "#cbd5e1").setOrigin(0, 0.5);
  }

  // Reception desk and a small live status board.
  g.fillStyle(p.cedarDark, 1);
  g.fillRoundedRect(118, 226, 224, 34, 5);
  g.fillStyle(p.cedar, 1);
  g.fillRect(126, 220, 208, 10);
  g.fillStyle(p.parchment, 1);
  g.fillRect(148, 236, 56, 16);
  g.fillRect(216, 236, 56, 16);
  g.fillStyle(p.lantern, 1);
  g.fillCircle(300, 244, 7);
  text(scene, fixtures, 230, 274, "LIVE LAB STATUS", 9, "#e8d8b8");

  // Three monitor desks make the multi-Agent area read as a working room.
  for (const [x, color] of [[590, p.water], [704, p.moss], [818, p.lantern]] as const) {
    g.fillStyle(p.cedarDark, 1);
    g.fillRect(x - 42, 242, 84, 16);
    g.fillStyle(p.indigoShadow, 1);
    g.fillRoundedRect(x - 25, 202, 50, 30, 3);
    g.fillStyle(color, 0.82);
    g.fillRect(x - 20, 207, 40, 20);
    g.fillStyle(p.parchment, 0.55);
    g.fillRect(x - 14, 212, 24, 2);
    g.fillRect(x - 14, 218, 16, 2);
    g.fillStyle(p.cedar, 1);
    g.fillRect(x - 4, 232, 8, 10);
  }

  // Memory table, notes and three evidence seats.
  g.fillStyle(p.cedarDark, 1);
  g.fillEllipse(248, 410, 132, 54);
  g.fillStyle(p.cedar, 1);
  g.fillEllipse(248, 404, 124, 48);
  g.fillStyle(p.parchment, 1);
  g.fillRect(214, 394, 28, 18);
  g.fillRect(254, 398, 30, 18);
  g.fillStyle(p.water, 1);
  g.fillCircle(248, 405, 8);
  for (const [x, y] of [[148, 406], [350, 406], [248, 458]] as const) {
    g.fillStyle(p.indigoShadow, 0.85);
    g.fillRoundedRect(x - 16, y - 7, 32, 14, 4);
    g.fillStyle(p.moss, 0.9);
    g.fillRect(x - 10, y - 4, 20, 7);
  }
  text(scene, fixtures, 248, 466, "TRACEABLE MEMORY", 9, "#e8d8b8");

  // Evaluation console, quality score, and a visible release gate.
  g.fillStyle(p.indigoShadow, 1);
  g.fillRoundedRect(578, 380, 174, 66, 5);
  g.fillStyle(p.water, 0.8);
  g.fillRect(590, 392, 62, 38);
  g.fillStyle(p.moss, 0.8);
  g.fillRect(662, 392, 78, 12);
  g.fillStyle(p.lantern, 0.9);
  g.fillRect(662, 414, 58, 8);
  text(scene, fixtures, 620, 424, "98", 18, "#ffffff");
  g.fillStyle(p.cedarDark, 1);
  g.fillRect(806, 380, 64, 70);
  g.fillStyle(p.vermilion, 1);
  g.fillRect(814, 388, 48, 8);
  g.fillStyle(p.lantern, 0.9);
  g.fillRect(820, 404, 36, 32);
  g.fillStyle(p.parchment, 0.7);
  g.fillRect(824, 410, 28, 4);
  g.fillRect(824, 420, 20, 4);
  text(scene, fixtures, 838, 462, "RELEASE GATE", 9, "#e8d8b8");

  drawPlant(scene, fixtures, 82, 462);
  drawPlant(scene, fixtures, 892, 462);
  text(scene, fixtures, 480, 116, "AGENT LAB · 实验世界入口", 16, "#f8fafc");
}

export function drawDedicatedOfficeZone(
  scene: Scene,
  zoneId: string,
  viewportWidth: number,
  viewportHeight: number,
): boolean {
  const sx = viewportWidth / 960;
  const sy = viewportHeight / 540;
  if (zoneId === "lobby") {
    drawDojoLobby(scene, sx, sy);
    return true;
  }
  if (zoneId === "collab-room") {
    drawCollabRoom(scene, sx, sy);
    return true;
  }
  if (zoneId === "review-station") {
    drawReviewStation(scene, sx, sy);
    return true;
  }
  if (zoneId === "agent-lab") {
    drawAgentLab(scene, sx, sy);
    return true;
  }
  return false;
}
