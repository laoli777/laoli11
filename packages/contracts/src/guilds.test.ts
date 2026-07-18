import { describe, expect, it } from "vitest";
import {
  guildJoinRequestSchema,
  guildMeetingSchema,
  guildWorkspaceSchema,
  updateGuildMemberRoleSchema
} from "./guilds";

describe("guild collaboration contracts", () => {
  it("accepts join requests, vice leaders and active meetings", () => {
    expect(updateGuildMemberRoleSchema.parse({ role: "vice_leader" })).toEqual({ role: "vice_leader" });
    expect(guildJoinRequestSchema.parse({
      id: "request-1",
      guildId: "guild-1",
      userId: "student-4",
      role: "member",
      status: "requested",
      invitedById: null,
      invitedAt: null,
      respondedAt: null,
      createdAt: "2026-07-16T03:00:00.000Z",
      updatedAt: "2026-07-16T03:00:00.000Z",
      guildName: "Morning Forge",
      applicantName: "New One",
      applicantEmail: "new-one@academy.test"
    })).toMatchObject({ status: "requested", applicantName: "New One" });

    const meeting = guildMeetingSchema.parse({
      id: "meeting-1",
      guildId: "guild-1",
      title: "本周协作会议",
      agenda: "确定任务分工和验收标准",
      status: "active",
      startedById: "student-1",
      startedByName: "Lin",
      startedAt: "2026-07-16T03:00:00.000Z",
      endedAt: null
    });
    expect(guildWorkspaceSchema.parse({
      guildId: "guild-1",
      guildName: "Morning Forge",
      roomId: "room-guild-guild-1",
      roomName: "Morning Forge",
      memberRole: "vice_leader",
      canManageMeeting: true,
      activeMeeting: meeting
    })).toMatchObject({ roomName: "Morning Forge", canManageMeeting: true });
  });
});
