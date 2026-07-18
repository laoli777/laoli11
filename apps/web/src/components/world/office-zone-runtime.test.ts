import { describe, expect, it } from "vitest";
import {
  buildOfficeZoneRuntimeSnapshot,
  buildReviewRuntimeCards,
  buildWorkstationRuntimeRows,
} from "./office-zone-runtime";

describe("office zone runtime snapshot", () => {
  it("derives every public room metric from real avatars and quests", () => {
    const snapshot = buildOfficeZoneRuntimeSnapshot({
      currentDay: 3,
      controlledStudentId: "student-self",
      dataState: "live",
      avatars: [
        {
          studentId: "student-self",
          displayName: "Self",
          status: "working",
          currentZone: "workstations",
          lastActiveAt: null,
          activitySummary: "实现前端页面",
          agentRole: "frontend-developer",
          visualRole: "coder",
          movementLocked: true,
        },
        {
          studentId: "student-collab",
          displayName: "Collab",
          status: "online",
          currentZone: "collab-room",
          lastActiveAt: null,
          activitySummary: "等待协作",
        },
        {
          studentId: "student-review",
          displayName: "Review",
          status: "reviewing",
          currentZone: "review-station",
          lastActiveAt: null,
          activitySummary: "AI 初评中",
        },
        {
          studentId: "student-offline",
          displayName: "Offline",
          status: "offline",
          currentZone: "collab-room",
          lastActiveAt: null,
          activitySummary: "离线",
        },
      ],
      quests: [
        { id: "day-1", title: "完成", status: "completed" },
        { id: "day-2", title: "进行", status: "open" },
      ] as never,
    });

    expect(snapshot).toMatchObject({
      currentDay: 3,
      onlineCount: 3,
      openTaskCount: 1,
      completedTaskCount: 1,
      workstation: {
        connected: true,
        status: "working",
        activitySummary: "实现前端页面",
        movementLocked: true,
      },
      collaboration: { participantCount: 1, activeCount: 0 },
      review: { roomCount: 1, activeCount: 1 },
    });
    expect(buildWorkstationRuntimeRows(snapshot).map((row) => row.value)).toEqual([
      "1",
      "1",
      "0",
      "1",
    ]);
  });

  it("does not invent teacher queue numbers for a student view", () => {
    const snapshot = buildOfficeZoneRuntimeSnapshot({
      currentDay: 1,
      avatars: [],
      quests: [],
      dataState: "live",
    });

    expect(buildReviewRuntimeCards(snapshot).map((card) => [card.label, card.value])).toEqual([
      ["IN REVIEW", "0"],
      ["IN ROOM", "0"],
      ["AI QUEUE", "--"],
      ["TEACHER", "--"],
    ]);
  });

  it("uses the teacher review summary only when the backend supplied it", () => {
    const snapshot = buildOfficeZoneRuntimeSnapshot({
      currentDay: 1,
      avatars: [],
      quests: [],
      teacherReviewMetrics: {
        queuedCount: 2,
        pendingCount: 4,
        reviewedToday: 7,
        flaggedCount: 1,
      },
    });

    expect(buildReviewRuntimeCards(snapshot).map((card) => card.value)).toEqual([
      "2",
      "4",
      "7",
      "1",
    ]);
  });
});
