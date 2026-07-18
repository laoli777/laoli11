import { describe, expect, it } from "vitest";
import { teacherDashboardSchema } from "./teacher-dashboard.js";

describe("teacher dashboard contract", () => {
  it("accepts a complete teacher command-center payload", () => {
    const payload = {
      generatedAt: "2026-07-16T02:00:00.000Z",
      scope: {
        courseWorldId: "course-world-1",
        dayId: "day-1",
        dayTitle: "首次 Agent 协作",
        cohorts: [{ id: "cohort-1", name: "Agent 实验世界" }],
      },
      summary: {
        totalStudents: 3,
        onlineAgents: 1,
        completionRate: 33,
        pendingReviews: 2,
        openHelpRequests: 1,
        attentionCount: 1,
      },
      progress: {
        total: 3,
        notStarted: 1,
        submitted: 1,
        reviewed: 1,
        completionRate: 33,
      },
      reviews: {
        queued: 1,
        pendingTeacherDecision: 1,
        needsTeacher: 0,
        reviewedToday: 1,
        flagged: 0,
      },
      agents: {
        notConnected: 1,
        offline: 1,
        online: 1,
        working: 0,
        tasks: {
          queued: 1,
          running: 0,
          completedToday: 1,
          failed: 0,
          needsTeacher: 0,
        },
      },
      help: {
        open: 1,
        claimed: 0,
        resolvedToday: 1,
        byCategory: {
          blocked: 1,
          environment: 0,
          question: 0,
          review: 0,
          other: 0,
        },
      },
      attention: [
        {
          studentId: "student-1",
          displayName: "Lin",
          severity: "critical",
          reasons: ["help_blocked"],
        },
      ],
      students: [
        {
          studentId: "student-1",
          displayName: "Lin",
          cohortName: "Agent 实验世界",
          progressStatus: "reviewed",
          connectorStatus: "online",
          agentTaskStatus: "completed",
          attentionSeverity: "critical",
          attentionReasons: ["help_blocked"],
        },
      ],
    };

    expect(teacherDashboardSchema.parse(payload)).toEqual(payload);
  });
});
