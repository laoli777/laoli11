import { describe, expect, it } from "vitest";
import {
  OFFICE_ZONE_DEPTHS,
  buildLobbyDashboardCards,
  buildOfficeZoneVisualManifest,
  formatLobbyClock,
  officeFootDepth,
  buildWorkstationFallbackVisualConfig,
  PIXEL_DOJO_WORKSTATION_FALLBACK_MOTIFS,
  buildCollaborationHelpMarker,
  buildReviewStatusMarkers,
  PIXEL_DOJO_LOBBY_MOTIFS,
  PIXEL_DOJO_COLLAB_LAYOUT,
  PIXEL_DOJO_REVIEW_LAYOUT,
} from "./office-zone-visuals";

describe("buildOfficeZoneVisualManifest", () => {
  it("maps collaboration help states to visible dojo markers", () => {
    expect(buildCollaborationHelpMarker("open")).toEqual({
      state: "open",
      label: "求助等待中",
      tone: "vermilion",
      pulse: true,
    });
    expect(buildCollaborationHelpMarker("claimed")).toMatchObject({
      label: "助教处理中",
      tone: "lantern",
      pulse: true,
    });
    expect(buildCollaborationHelpMarker("resolved")).toMatchObject({
      label: "求助已解决",
      tone: "moss",
      pulse: false,
    });
  });

  it("keeps review decision markers explicit without inventing counts", () => {
    expect(buildReviewStatusMarkers("live", {
      pendingCount: 3,
      queuedCount: 1,
      flaggedCount: 2,
    })).toEqual([
      { key: "pending", label: "待评审", value: "3", tone: "lantern" },
      { key: "approve", label: "通过", value: "--", tone: "moss" },
      { key: "adjust", label: "需调整", value: "--", tone: "vermilion" },
      { key: "flagged", label: "重点关注", value: "2", tone: "water" },
    ]);
    expect(buildReviewStatusMarkers("degraded", null).map((marker) => marker.value)).toEqual([
      "--", "--", "--", "--",
    ]);
  });

  it("defines a layered safe fallback when workstation data is unavailable", () => {
    expect(PIXEL_DOJO_WORKSTATION_FALLBACK_MOTIFS).toEqual([
      "cedar-grid-floor",
      "bamboo-focus-bays",
      "shoji-light-panels",
      "safe-status-scroll",
    ]);
    expect(buildWorkstationFallbackVisualConfig("degraded")).toEqual({
      mode: "safe-degraded",
      title: "连接暂不可用",
      subtitle: "道场布局仍可浏览，实时 Agent 状态将在恢复后显示",
      showLiveValues: false,
    });
  });

  it("declares the lobby motifs required by the pixel dojo design", () => {
    expect(PIXEL_DOJO_LOBBY_MOTIFS).toEqual([
      "cedar-welcome-desk",
      "shoji-backdrop",
      "bamboo-garden",
      "stone-lantern",
      "raked-gravel-path",
      "cedar-entry-gate",
      "moss-stone-border",
      "lantern-glow",
    ]);
  });

  it("declares dojo compositions for collaboration and review rooms", () => {
    expect(PIXEL_DOJO_COLLAB_LAYOUT).toEqual({
      center: "round-low-table",
      seats: "floor-cushions",
      edge: "koi-garden",
    });
    expect(PIXEL_DOJO_REVIEW_LAYOUT).toEqual({
      floor: "raised-tatami",
      desk: "teacher-long-desk",
      wall: "submission-display",
      lighting: "symmetric-lanterns",
    });
  });

  it("declares complete visual blocks for each dedicated room", () => {
    expect(buildOfficeZoneVisualManifest()).toEqual({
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
    });
  });

  it("sorts furniture and actors by their floor contact point", () => {
    expect(OFFICE_ZONE_DEPTHS.wall).toBeLessThan(officeFootDepth(120));
    expect(officeFootDepth(280)).toBeLessThan(officeFootDepth(360));
    expect(OFFICE_ZONE_DEPTHS.labels).toBeGreaterThan(officeFootDepth(540));
  });

  it("formats the lobby clock from the browser local time", () => {
    expect(formatLobbyClock(new Date(2026, 6, 15, 9, 8, 7))).toBe("09:08:07");
    expect(formatLobbyClock(new Date(2026, 6, 15, 23, 59, 59))).toBe("23:59:59");
  });

  it("formats the current course day and real online Agent count", () => {
    const cards = buildLobbyDashboardCards({ currentDay: 7, onlineCount: 1 });

    expect(cards.find((card) => card.key === "today")?.value).toBe("DAY 07");
    expect(cards.find((card) => card.key === "online")?.value).toBe("1 AGENT");
  });

  it("shows an explicit lobby error state instead of a fake zero", () => {
    const cards = buildLobbyDashboardCards({
      currentDay: 1,
      onlineCount: 0,
      dataState: "degraded",
    });

    expect(cards.find((card) => card.key === "online")?.value).toBe("UNAVAILABLE");
  });
});
