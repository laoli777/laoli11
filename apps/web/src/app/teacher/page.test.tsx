import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TeacherPage from "./page";

const getCookie = vi.fn();

vi.mock("next/headers", () => ({
  cookies: () => ({
    get: getCookie
  })
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() })
}));

describe("teacher page", () => {
  beforeEach(() => {
    window.localStorage.clear();
    getCookie.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders the teacher workbench from live quests and reviews", async () => {
    getCookie.mockReturnValue({ value: "session_teacher-1" });
    window.localStorage.setItem(
      "agent-guild-session",
      JSON.stringify({
        token: "session_teacher-1",
        user: {
          id: "teacher-1",
          role: "teacher",
          displayName: "Teacher Lin"
        }
      })
    );

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);

      if (url.endsWith("/auth/session")) {
        return {
          ok: true,
          json: async () => ({
            token: "session_teacher-1",
            user: {
              id: "teacher-1",
              role: "teacher",
              displayName: "Teacher Lin"
            }
          })
        } as Response;
      }

      if (url.endsWith("/quests")) {
        return {
          ok: true,
          json: async () => [
            { id: "day-1", title: "First Agent Session", status: "completed" },
            { id: "day-2", title: "Prompt Iteration", status: "open" },
            { id: "day-3", title: "Peer Review Prep", status: "locked" }
          ]
        } as Response;
      }

      if (url.endsWith("/classrooms/sessions/active")) {
        return {
          ok: true,
          json: async () => ({
            session: { id: "class-1", courseWorldId: "course-1", dayId: "day-2", status: "live", version: 1, currentStageId: null, startedAt: null, endedAt: null },
            currentStage: null,
            stages: [],
            helpRequests: [],
            viewer: { role: "teacher", canControlStages: true, canHandleHelp: true },
            serverNow: "2026-07-16T08:00:00.000Z"
          })
        } as Response;
      }

      if (url.endsWith("/classrooms/sessions/class-1/help-requests")) {
        return { ok: true, json: async () => [] } as Response;
      }

      if (url.includes("/teacher/dashboard?dayId=day-2")) {
        return {
          ok: true,
          json: async () => ({
            generatedAt: "2026-07-16T08:00:00.000Z",
            scope: {
              courseWorldId: "course-1",
              dayId: "day-2",
              dayTitle: "Prompt Iteration",
              cohorts: [{ id: "cohort-1", name: "Agent 实验世界" }]
            },
            summary: { totalStudents: 3, onlineAgents: 2, completionRate: 33, pendingReviews: 1, openHelpRequests: 0, attentionCount: 1 },
            progress: { total: 3, notStarted: 1, submitted: 1, reviewed: 1, completionRate: 33 },
            reviews: { queued: 0, pendingTeacherDecision: 1, needsTeacher: 0, reviewedToday: 1, flagged: 1 },
            agents: { notConnected: 1, offline: 0, online: 1, working: 1, tasks: { queued: 0, running: 1, completedToday: 0, failed: 0, needsTeacher: 0 } },
            help: { open: 0, claimed: 0, resolvedToday: 0, byCategory: { blocked: 0, environment: 0, question: 0, review: 0, other: 0 } },
            attention: [{ studentId: "student-2", displayName: "Mo", severity: "warning", reasons: ["review_needs_teacher"] }],
            students: [
              { studentId: "student-1", displayName: "Lin", cohortName: "Agent 实验世界", progressStatus: "reviewed", connectorStatus: "online", agentTaskStatus: "running", attentionSeverity: null, attentionReasons: [] },
              { studentId: "student-2", displayName: "Mo", cohortName: "Agent 实验世界", progressStatus: "submitted", connectorStatus: "not_connected", agentTaskStatus: null, attentionSeverity: "warning", attentionReasons: ["review_needs_teacher"] },
              { studentId: "student-3", displayName: "Kai", cohortName: "Agent 实验世界", progressStatus: "not_started", connectorStatus: "offline", agentTaskStatus: null, attentionSeverity: null, attentionReasons: [] }
            ]
          })
        } as Response;
      }

      if (url.endsWith("/agent-orchestration/runs")) {
        return { ok: true, json: async () => [] } as Response;
      }

      if (url.endsWith("/quests/progress")) {
        return {
          ok: true,
          json: async () => [
            {
              courseWorldId: "course-1",
              dayId: "day-2",
              title: "Agent Tool Homework",
              status: "open",
              description: "Build an Agent that can call one tool.",
              homework: "Submit the implementation and execution log.",
              acceptanceCriteria: ["Tool call succeeds"],
              dueAt: null,
              publishedAt: "2026-07-14T03:00:00.000Z",
              teacherId: "teacher-1",
              summary: { total: 3, notStarted: 1, submitted: 1, reviewed: 1 },
              students: []
            }
          ]
        } as Response;
      }

      if (url.endsWith("/agent-connectors/me")) {
        return { ok: true, json: async () => null } as Response;
      }

      if (url.includes("/website-lottery/days/day-2/results")) {
        return { ok: true, json: async () => ({ dayId: "day-2", items: [] }) } as Response;
      }

      if (url.includes("/website-lottery/days/day-2")) {
        return { ok: true, json: async () => ({ dayId: "day-2", options: [], draw: null }) } as Response;
      }

      if (url.includes("/learning-insights/class")) {
        return { ok: true, json: async () => ({ commonIssues: [], topPerformers: ["Lin"], needsAttention: ["Mo"], classProgress: "1/3 已评审" }) } as Response;
      }

      if (url.includes("/reviews?")) {
        return {
          ok: true,
          json: async () => ({
            summary: {
              pendingCount: 1,
              reviewedToday: 1,
              flaggedCount: 1
            },
            items: [
              {
                submissionId: "submission-2",
                studentName: "Mo",
                guildName: "Morning Forge",
                reviewStatus: "teacher_decided",
                suggestedScore: 85,
                finalScore: 90,
                decision: "adjust",
                isPendingTeacherDecision: false,
                rationale: "补充过程截图后再通过。",
                dayLabel: "Day 2",
                submittedAt: "2026-06-29T09:00:00.000Z"
              }
            ],
            pagination: { page: 1, pageSize: 50, total: 1 }
          })
        } as Response;
      }

      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(await TeacherPage({}));

    expect(screen.getByRole("heading", { name: "老师工作台" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "进入我的主城区" })).toHaveAttribute("href", "/");
    const sectionNavigation = screen.getByRole("navigation", { name: "老师工作台分区导航" });
    expect(sectionNavigation).toHaveTextContent("教学总览");
    expect(sectionNavigation).toHaveTextContent("课堂运行");
    expect(sectionNavigation).toHaveTextContent("任务与 Agent");
    expect(sectionNavigation).toHaveTextContent("评审中心");
    expect(sectionNavigation).toHaveTextContent("学生与协作");
    expect(screen.getByRole("heading", { name: "教学总览" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /已评审 1 人，已提交 1 人，未开始 1 人/ })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /评审状态分布：AI 评审中 0，待老师裁定 1/ })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Agent 接入状态分布：工作中 1/ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "每日关卡" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "任务发布与作业进度" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Agent Tool Homework" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "老师 Agent" })).toBeInTheDocument();
    expect(screen.queryByText("待老师裁定 1")).not.toBeInTheDocument();
    expect(screen.getAllByText("Mo").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("Morning Forge")).toBeInTheDocument();
    expect(screen.getByText("需要调整")).toBeInTheDocument();
    expect(screen.getByText("终评分 90")).toBeInTheDocument();
    expect(screen.getAllByText("Day 2")).toHaveLength(1);
    expect(screen.getAllByText("Prompt Iteration").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("heading", { name: "学生与协作" })).toBeInTheDocument();
    expect(screen.queryByText("Agent 实验世界")).not.toBeInTheDocument();
    expect(screen.getAllByText("评审需要老师接管").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole("link", { name: "进入聊天室 →" }).some((link) => link.getAttribute("href") === "/chat?roomId=room-chat-student-2")).toBe(true);
    expect(globalThis.fetch).toHaveBeenCalledWith("http://localhost:3001/reviews?page=1&pageSize=50", expect.objectContaining({
      cache: "no-store",
      headers: {
        Authorization: "Bearer session_teacher-1"
      }
    }));
    await waitFor(() => {
      expect(screen.getByText("当前登录：Teacher Lin（老师）")).toBeInTheDocument();
    });
  });

  it("asks unauthenticated visitors to log in before entering the teacher workbench", async () => {
    getCookie.mockReturnValue(undefined);

    render(await TeacherPage({}));

    expect(screen.getByRole("heading", { name: "老师工作台" })).toBeInTheDocument();
    expect(screen.getByText("请先登录老师账号。")).toBeInTheDocument();
  });

  it("blocks students from entering the teacher workbench", async () => {
    getCookie.mockReturnValue({ value: "session_student-1" });
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);

      if (url.endsWith("/auth/session")) {
        return {
          ok: true,
          json: async () => ({
            token: "session_student-1",
            user: {
              id: "student-1",
              role: "student",
              displayName: "Lin"
            }
          })
        } as Response;
      }

      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(await TeacherPage({}));

    expect(screen.getByRole("heading", { name: "老师工作台" })).toBeInTheDocument();
    expect(screen.getByText("当前账号无权进入老师工作台。")).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText("当前登录：未登录")).toBeInTheDocument();
    });
  });

  it("lets an assigned assistant enter and shows only the help queue", async () => {
    getCookie.mockReturnValue({ value: "session_assistant-1" });
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/auth/session")) {
        return { ok: true, json: async () => ({ token: "session_assistant-1", user: { id: "student-2", role: "student", displayName: "Kai" } }) } as Response;
      }
      if (url.endsWith("/classrooms/sessions/active")) {
        return { ok: true, json: async () => ({
          session: { id: "class-1", courseWorldId: "course-1", dayId: "day-1", status: "live", version: 1, currentStageId: null, startedAt: null, endedAt: null },
          currentStage: null, stages: [], helpRequests: [],
          viewer: { role: "assistant", canControlStages: false, canHandleHelp: true },
          serverNow: "2026-07-12T09:00:00.000Z"
        }) } as Response;
      }
      if (url.endsWith("/classrooms/sessions/class-1/help-requests")) return { ok: true, json: async () => [] } as Response;
      if (url.endsWith("/quests")) return { ok: true, json: async () => [] } as Response;
      if (url.includes("/reviews?")) return { ok: true, json: async () => ({ summary: { pendingCount: 0, reviewedToday: 0, flaggedCount: 0 }, items: [], pagination: { page: 1, pageSize: 50, total: 0 } }) } as Response;
      if (url.endsWith("/agent-avatars")) return { ok: true, json: async () => [] } as Response;
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(await TeacherPage({}));

    expect(screen.getByRole("heading", { name: "老师工作台" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "课堂求助队列" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "课堂指挥台" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "任务发布与作业进度" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "老师 Agent" })).not.toBeInTheDocument();
  });
});
