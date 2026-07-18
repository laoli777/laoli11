import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getShowcaseLeaderboard,
  getShowcaseReviewable,
  rateShowcaseWork,
  submitShowcaseWork
} from "../../lib/api-client";
import { ShowcasePanel } from "./showcase-panel";

vi.mock("../../lib/api-client", () => ({
  getShowcaseLeaderboard: vi.fn(),
  getShowcaseReviewable: vi.fn(),
  rateShowcaseWork: vi.fn(),
  submitShowcaseWork: vi.fn()
}));

const leaderboard = {
  dayId: "day-1",
  canSubmitWork: true,
  viewerWork: null,
  entries: [
    {
      id: "work-1",
      rank: 1,
      studentName: "Lin",
      projectTitle: "文件归档网站",
      projectUrl: "https://example.com/archive",
      finalScore: 90,
      studentRatingCount: 3,
      teacherRatingCount: 1,
      comments: [{ id: "comment-1", score: 5, comment: "配色清晰", createdAt: "2026-07-16T09:00:00.000Z" }]
    }
  ]
};

const reviewable = {
  dayId: "day-1",
  entries: [
    {
      id: "work-1",
      projectTitle: "文件归档网站",
      projectUrl: "https://example.com/archive",
      myRating: null
    }
  ]
};

describe("ShowcasePanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.setItem("agent-guild-session", JSON.stringify({
      token: "session-student-2",
      user: { id: "student-2", role: "student", displayName: "Mo" }
    }));
    vi.mocked(getShowcaseLeaderboard).mockResolvedValue(leaderboard);
    vi.mocked(getShowcaseReviewable).mockResolvedValue(reviewable);
    vi.mocked(submitShowcaseWork).mockResolvedValue({
      id: "work-2",
      projectTitle: "文件归档网站",
      projectUrl: "https://example.com/mo"
    });
    vi.mocked(rateShowcaseWork).mockResolvedValue({
      id: "rating-1",
      score: 4,
      comment: "排版舒服",
      updatedAt: "2026-07-16T09:00:00.000Z"
    });
  });

  it("shows public rankings but keeps authors out of the anonymous rating tab", async () => {
    render(<ShowcasePanel dayId="day-1" />);

    fireEvent.click(screen.getByRole("button", { name: "打开作品榜" }));

    const dialog = await screen.findByRole("dialog", { name: "作品榜窗口" });
    expect(dialog).toHaveTextContent("Lin");
    expect(dialog).toHaveTextContent("90.0");
    expect(dialog).toHaveTextContent("匿名评语：配色清晰");

    fireEvent.click(screen.getByRole("button", { name: "匿名评分" }));

    expect(dialog).toHaveTextContent("评分时不显示作者姓名");
    expect(dialog).toHaveTextContent("文件归档网站");
    expect(dialog).not.toHaveTextContent("Lin");
  });

  it("submits the URL and an anonymous aesthetic rating with the current session", async () => {
    render(<ShowcasePanel dayId="day-1" />);
    fireEvent.click(screen.getByRole("button", { name: "打开作品榜" }));
    await screen.findByText("文件归档网站");

    fireEvent.change(screen.getByLabelText("我的作品网址"), {
      target: { value: "https://example.com/mo" }
    });
    fireEvent.click(screen.getByRole("button", { name: "保存网址" }));
    await waitFor(() => {
      expect(submitShowcaseWork).toHaveBeenCalledWith("day-1", "https://example.com/mo", "session-student-2");
    });

    fireEvent.click(screen.getByRole("button", { name: "匿名评分" }));
    fireEvent.change(screen.getByLabelText("审美评分"), { target: { value: "4" } });
    fireEvent.change(screen.getByLabelText("匿名评语（可选）"), { target: { value: "排版舒服" } });
    fireEvent.click(screen.getByRole("button", { name: "匿名提交" }));
    await waitFor(() => {
      expect(rateShowcaseWork).toHaveBeenCalledWith(
        "work-1",
        { score: 4, comment: "排版舒服" },
        "session-student-2"
      );
    });
  });
});
