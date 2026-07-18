import { describe, expect, it } from "vitest";
import {
  INITIAL_WORKSTATION_ROLE_KEYS,
  WORKSTATION_HOME_BY_ROLE,
  avatarMoveCommandSchema,
  avatarMovementSchema,
  isAgentWorldTargetWalkable,
  isWorkstationTargetWalkable,
} from "./agent-world.js";

describe("private Agent workstation contracts", () => {
  it("exposes the four initial model-selectable roles and their home positions", () => {
    expect(INITIAL_WORKSTATION_ROLE_KEYS).toEqual([
      "ta",
      "frontend-developer",
      "qa",
      "deployment-release",
    ]);
    expect(WORKSTATION_HOME_BY_ROLE.qa).toEqual({
      x: 122,
      y: 348,
      facing: "right",
    });
  });

  it("accepts canonical workstation movement and rejects out-of-bounds targets", () => {
    expect(
      avatarMoveCommandSchema.safeParse({
        commandId: "move-1",
        zone: "workstations",
        targetX: 468,
        targetY: 282,
      }).success,
    ).toBe(true);
    expect(
      avatarMoveCommandSchema.safeParse({
        commandId: "move-2",
        zone: "workstations",
        targetX: 999,
        targetY: 282,
      }).success,
    ).toBe(false);
  });

  it("requires versioned movement broadcasts", () => {
    expect(
      avatarMovementSchema.parse({
        commandId: "move-1",
        studentId: "student-1",
        zone: "workstations",
        targetX: 468,
        targetY: 282,
        facing: "down",
        revision: 3,
        source: "manual",
        updatedAt: "2026-07-15T08:00:00.000Z",
      }).revision,
    ).toBe(3);
  });

  it("keeps click targets away from walls and workstation furniture", () => {
    expect(isWorkstationTargetWalkable(468, 282)).toBe(true);
    expect(isWorkstationTargetWalkable(122, 214)).toBe(false);
    expect(isWorkstationTargetWalkable(24, 282)).toBe(false);
  });

  it("accepts movement in every world zone while keeping targets inside safe bounds", () => {
    for (const zone of ["lobby", "workstations", "collab-room", "review-station", "agent-lab"] as const) {
      expect(
        avatarMoveCommandSchema.safeParse({
          commandId: `move-${zone}`,
          zone,
          targetX: 500,
          targetY: 300,
        }).success,
      ).toBe(true);
    }

    expect(isAgentWorldTargetWalkable("lobby", 500, 300)).toBe(true);
    expect(isAgentWorldTargetWalkable("agent-lab", 500, 300)).toBe(true);
    expect(isAgentWorldTargetWalkable("agent-lab", 20, 300)).toBe(false);
    expect(isAgentWorldTargetWalkable("collab-room", 10, 300)).toBe(false);
    expect(isAgentWorldTargetWalkable("workstations", 122, 214)).toBe(false);
  });

  it("broadcasts the zone that owns a persisted movement", () => {
    expect(
      avatarMovementSchema.parse({
        commandId: "move-lobby",
        studentId: "student-1",
        zone: "lobby",
        targetX: 500,
        targetY: 300,
        facing: "right",
        revision: 4,
        source: "manual",
        updatedAt: "2026-07-15T08:00:00.000Z",
      }).zone,
    ).toBe("lobby");
  });
});
