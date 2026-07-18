import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getTeacherDashboard, type TeacherDashboard } from "../../lib/api-client";
import { TeacherDashboardPanel } from "./teacher-dashboard";

const refresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh })
}));

vi.mock("../../lib/api-client", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../lib/api-client")>();
  return {
    ...original,
    getTeacherDashboard: vi.fn()
  };
});

const dashboard: TeacherDashboard = {
  generatedAt: "2026-07-16T08:00:00.000Z",
  scope: {
    courseWorldId: "course-1",
    dayId: "day-2",
    dayTitle: "Prompt Iteration",
    cohorts: [{ id: "cohort-1", name: "Agent 实验世界" }]
  },
  summary: {
    totalStudents: 3,
    onlineAgents: 2,
    completionRate: 33,
    pendingReviews: 2,
    openHelpRequests: 1,
    attentionCount: 1
  },
  progress: { total: 3, notStarted: 1, submitted: 1, reviewed: 1, completionRate: 33 },
  reviews: { queued: 1, pendingTeacherDecision: 1, needsTeacher: 0, reviewedToday: 2, flagged: 1 },
  agents: {
    notConnected: 0,
    offline: 1,
    online: 1,
    working: 1,
    tasks: { queued: 1, running: 1, completedToday: 0, failed: 0, needsTeacher: 0 }
  },
  help: {
    open: 1,
    claimed: 0,
    resolvedToday: 2,
    byCategory: { blocked: 0, environment: 0, question: 1, review: 0, other: 0 }
  },
  attention: [
    {
      studentId: "student-2",
      displayName: "王同学",
      severity: "warning",
      reasons: ["help_requested", "agent_failed"]
    }
  ],
  students: []
};

describe("TeacherDashboardPanel", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    refresh.mockReset();
    vi.mocked(getTeacherDashboard).mockReset();
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "visible"
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders the six metrics and three accessible visual summaries", () => {
    render(<TeacherDashboardPanel initialDashboard={dashboard} dayId="day-2" token="teacher-token" />);

    expect(screen.getByRole("heading", { name: "教学总览" })).toBeInTheDocument();
    expect(screen.getByText("真实学生")).toBeInTheDocument();
    expect(screen.getByText("Agent 在线")).toBeInTheDocument();
    expect(screen.getAllByText("需关注学生")).toHaveLength(2);
    expect(screen.getByRole("img", { name: /已评审 1 人，已提交 1 人，未开始 1 人/ })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /评审状态分布：AI 评审中 1/ })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Agent 接入状态分布：工作中 1/ })).toBeInTheDocument();
    expect(screen.getByText("王同学")).toBeInTheDocument();
    expect(screen.getByText("正在请求老师协助 · Agent 任务执行失败")).toBeInTheDocument();
  });

  it("renders an explicit empty-class state without inventing students or tasks", () => {
    const emptyDashboard: TeacherDashboard = {
      ...dashboard,
      generatedAt: new Date(0).toISOString(),
      summary: { totalStudents: 0, onlineAgents: 0, completionRate: 0, pendingReviews: 0, openHelpRequests: 0, attentionCount: 0 },
      progress: { total: 0, notStarted: 0, submitted: 0, reviewed: 0, completionRate: 0 },
      reviews: { queued: 0, pendingTeacherDecision: 0, needsTeacher: 0, reviewedToday: 0, flagged: 0 },
      agents: { notConnected: 0, offline: 0, online: 0, working: 0, tasks: { queued: 0, running: 0, completedToday: 0, failed: 0, needsTeacher: 0 } },
      help: { open: 0, claimed: 0, resolvedToday: 0, byCategory: { blocked: 0, environment: 0, question: 0, review: 0, other: 0 } },
      attention: [],
      students: []
    };

    render(<TeacherDashboardPanel initialDashboard={emptyDashboard} dayId="day-2" token="teacher-token" initiallyDegraded />);

    expect(screen.getByText("数据可能已过期")).toBeInTheDocument();
    expect(screen.getByText("当前没有明确异常，继续关注课堂进度即可。")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /已评审 0 人，已提交 0 人，未开始 0 人/ })).toBeInTheDocument();
  });

  it("refreshes every 30 seconds and preserves the last successful data on failure", async () => {
    vi.mocked(getTeacherDashboard)
      .mockResolvedValueOnce({
        ...dashboard,
        generatedAt: "2026-07-16T08:00:30.000Z",
        summary: { ...dashboard.summary, onlineAgents: 3 }
      })
      .mockRejectedValueOnce(new Error("offline"));

    render(<TeacherDashboardPanel initialDashboard={dashboard} dayId="day-2" token="teacher-token" />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(getTeacherDashboard).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Agent 在线").closest("article")).toHaveTextContent("3个");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(getTeacherDashboard).toHaveBeenCalledTimes(2);
    expect(screen.getByText("数据可能已过期")).toBeInTheDocument();
    expect(screen.getByText("Agent 在线").closest("article")).toHaveTextContent("3个");
  });

  it("pauses while hidden and refreshes immediately after visibility is restored", async () => {
    vi.mocked(getTeacherDashboard).mockResolvedValue(dashboard);
    render(<TeacherDashboardPanel initialDashboard={dashboard} dayId="day-2" token="teacher-token" />);

    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(getTeacherDashboard).not.toHaveBeenCalled();

    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await Promise.resolve();
    });
    expect(getTeacherDashboard).toHaveBeenCalledTimes(1);
  });

  it("manually refreshes the whole workbench after a successful dashboard refresh", async () => {
    vi.mocked(getTeacherDashboard).mockResolvedValue(dashboard);
    render(<TeacherDashboardPanel initialDashboard={dashboard} dayId="day-2" token="teacher-token" />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "刷新全部" }));
      await Promise.resolve();
    });
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
