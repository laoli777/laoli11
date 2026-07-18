import { UserRole } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { AgentWorldService } from "./agent-world.service";

describe("AgentWorldService multi-zone movement", () => {
  it("persists and returns the room that owns a manual movement", async () => {
    const updatedAt = new Date("2026-07-15T08:00:00.000Z");
    const upsert = vi.fn().mockResolvedValue({
      studentId: "student-1",
      currentZone: "collab-room",
      positionX: 620,
      positionY: 360,
      facing: "right",
      revision: 1,
      updatedAt,
    });
    const prisma = {
      user: {
        findUnique: vi.fn().mockResolvedValue({
          role: UserRole.student,
          agentTeamBinding: { roleKey: "frontend-developer" },
        }),
      },
      agentTask: { findFirst: vi.fn().mockResolvedValue(null) },
      reviewResult: { findFirst: vi.fn().mockResolvedValue(null) },
      guildMembership: { findFirst: vi.fn().mockResolvedValue({ id: "membership-1" }) },
      agentWorldState: {
        findUnique: vi.fn().mockResolvedValue(null),
        upsert,
      },
    };
    const service = new AgentWorldService(prisma as never);

    await expect(
      service.moveAvatar("student-1", {
        commandId: "move-in-collab-room",
        zone: "collab-room",
        targetX: 620,
        targetY: 360,
      }),
    ).resolves.toEqual({
      accepted: true,
      movement: {
        commandId: "move-in-collab-room",
        studentId: "student-1",
        zone: "collab-room",
        targetX: 620,
        targetY: 360,
        facing: "right",
        revision: 1,
        source: "manual",
        updatedAt: updatedAt.toISOString(),
      },
    });
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ currentZone: "collab-room" }),
      update: expect.objectContaining({ currentZone: "collab-room" }),
    }));
  });

  it("rejects collaboration-room movement without an active guild", async () => {
    const prisma = {
      user: {
        findUnique: vi.fn().mockResolvedValue({
          role: UserRole.student,
          agentTeamBinding: { roleKey: "frontend-developer" },
        }),
      },
      agentTask: { findFirst: vi.fn().mockResolvedValue(null) },
      reviewResult: { findFirst: vi.fn().mockResolvedValue(null) },
      guildMembership: { findFirst: vi.fn().mockResolvedValue(null) },
    };
    const service = new AgentWorldService(prisma as never);

    await expect(service.moveAvatar("student-outside", {
      commandId: "outside-collab",
      zone: "collab-room",
      targetX: 620,
      targetY: 360,
    })).resolves.toEqual({ accepted: false, reason: "guild_required" });
  });
});
