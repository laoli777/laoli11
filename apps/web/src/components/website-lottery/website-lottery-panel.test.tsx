import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getWebsiteLottery } from "../../lib/api-client";
import { WebsiteLotteryPanel } from "./website-lottery-panel";

vi.mock("../../lib/api-client", () => ({
  getWebsiteLottery: vi.fn()
}));

describe("WebsiteLotteryPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.setItem("agent-guild-session", JSON.stringify({ token: "session-student", user: { id: "student-1", role: "student", displayName: "Lin" } }));
    vi.mocked(getWebsiteLottery).mockResolvedValue({ dayId: "day-1", agentOnline: true, options: [{ id: "option-1", dayId: "day-1", label: "作品集网站", description: "展示项目", isActive: true, requiresCustomInput: false, sortOrder: 1 }], draw: null });
  });

  it("renders as a compact top website task and expands on demand", async () => {
    render(<WebsiteLotteryPanel dayId="day-1" />);

    const panel = await screen.findByLabelText("Day 网站任务抽取");
    const toggle = screen.getByRole("button", { name: "展开今日网站任务" });
    expect(panel).toHaveAttribute("data-placement", "below-zone-navigation");
    expect(panel).toHaveAttribute("data-expanded", "false");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("抽取今天要完成的网站任务")).not.toBeInTheDocument();

    fireEvent.click(toggle);

    expect(panel).toHaveAttribute("data-expanded", "true");
    expect(screen.getByRole("button", { name: "收起今日网站任务" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("抽取今天要完成的网站任务")).toBeInTheDocument();
  });

  it("shows the result confirmed with 1 in the local Agent conversation", async () => {
    vi.mocked(getWebsiteLottery).mockResolvedValue({
      dayId: "day-1",
      agentOnline: true,
      options: [],
      draw: {
        id: "draw-1",
        dayId: "day-1",
        studentId: "student-1",
        drawnAt: "2026-07-14T10:00:00.000Z",
        confirmation: 1,
        customContent: null,
        decidedAt: "2026-07-14T10:01:00.000Z",
        option: { id: "option-1", dayId: "day-1", label: "作品集网站", description: "展示项目", isActive: true, requiresCustomInput: false, sortOrder: 1 }
      }
    });
    render(<WebsiteLotteryPanel dayId="day-1" />);
    fireEvent.click(await screen.findByRole("button", { name: "展开今日网站任务" }));
    expect(await screen.findByText("作品集网站")).toBeInTheDocument();
    expect(screen.getByText(/输入 1 确认/)).toBeInTheDocument();
  });

  it("shows a pending custom result without a redraw button", async () => {
    vi.mocked(getWebsiteLottery).mockResolvedValue({
      dayId: "day-1",
      agentOnline: true,
      options: [],
      draw: {
        id: "draw-1",
        dayId: "day-1",
        studentId: "student-1",
        drawnAt: "2026-07-14T10:00:00.000Z",
        confirmation: null,
        customContent: null,
        decidedAt: null,
        option: { id: "option-custom", dayId: "day-1", label: "自定义网站主题", description: "由 Agent 提交", isActive: true, requiresCustomInput: true, sortOrder: 1 }
      }
    });

    render(<WebsiteLotteryPanel dayId="day-1" />);
    fireEvent.click(await screen.findByRole("button", { name: "展开今日网站任务" }));
    expect(await screen.findByText("待确认任务：自定义网站主题")).toBeInTheDocument();
    expect(screen.getByText(/输入自定义内容/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /重抽/ })).not.toBeInTheDocument();
  });

  it("tells the student to ask the Agent again after choosing 0", async () => {
    vi.mocked(getWebsiteLottery).mockResolvedValue({
      dayId: "day-1",
      agentOnline: true,
      options: [],
      draw: {
        id: "draw-1",
        dayId: "day-1",
        studentId: "student-1",
        drawnAt: "2026-07-14T10:00:00.000Z",
        confirmation: 0,
        customContent: null,
        decidedAt: "2026-07-14T10:01:00.000Z",
        option: { id: "option-1", dayId: "day-1", label: "作品集网站", description: "展示项目", isActive: true, requiresCustomInput: false, sortOrder: 1 }
      }
    });

    render(<WebsiteLotteryPanel dayId="day-1" />);
    fireEvent.click(await screen.findByRole("button", { name: "展开今日网站任务" }));
    expect(screen.getByText(/再次输入“网站任务”即可重抽/)).toBeInTheDocument();
  });

  it("keeps the website task visible when the teacher has not bound a task to this Day", async () => {
    vi.mocked(getWebsiteLottery).mockResolvedValue({ dayId: "day-2", agentOnline: true, options: [], draw: null });
    render(<WebsiteLotteryPanel dayId="day-2" />);
    const panel = await screen.findByLabelText("Day 网站任务抽取");
    expect(panel).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "展开今日网站任务" }));
    expect(screen.getByText("网站任务池待配置")).toBeInTheDocument();
  });

  it("marks a student without a Connector separately from an undrawn task", async () => {
    vi.mocked(getWebsiteLottery).mockResolvedValue({ dayId: "day-1", agentOnline: false, options: [{ id: "option-1", dayId: "day-1", label: "作品集网站", description: "展示项目", isActive: true, requiresCustomInput: false, sortOrder: 1 }], draw: null });
    render(<WebsiteLotteryPanel dayId="day-1" />);

    expect(await screen.findByText("有任务 · Connector 未接入")).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "展开今日网站任务" }));
    expect(screen.getByText("Connector：未接入")).toBeInTheDocument();
    expect(screen.getByText("当前账号未接入 Connector")).toBeInTheDocument();
  });

  it("refreshes the lottery status after the Agent connects", async () => {
    const option = { id: "option-1", dayId: "day-1", label: "作品集网站", description: "展示项目", isActive: true, requiresCustomInput: false, sortOrder: 1 };
    vi.mocked(getWebsiteLottery)
      .mockResolvedValueOnce({ dayId: "day-1", agentOnline: false, options: [option], draw: null })
      .mockResolvedValue({ dayId: "day-1", agentOnline: true, options: [option], draw: null });

    render(<WebsiteLotteryPanel dayId="day-1" />);
    fireEvent.click(await screen.findByRole("button", { name: "展开今日网站任务" }));
    expect(await screen.findByText("当前账号未接入 Connector")).toBeInTheDocument();

    window.dispatchEvent(new Event("focus"));

    expect(await screen.findByText(/本地会话命令：网站任务/)).toBeInTheDocument();
    expect(getWebsiteLottery).toHaveBeenCalledTimes(2);
  });
});
