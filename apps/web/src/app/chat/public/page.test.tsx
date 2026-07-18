import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import PublicChatPage from "./page";

const getServerSession = vi.hoisted(() => vi.fn());
const getPublicRoomsSafe = vi.hoisted(() => vi.fn());
const getPublicRoomDetail = vi.hoisted(() => vi.fn());

vi.mock("../../../lib/server-session", () => ({ getServerSession }));
vi.mock("../../../lib/api-client", () => ({ getPublicRoomsSafe, getPublicRoomDetail }));
vi.mock("../../../components/auth/session-banner", () => ({ SessionBanner: () => <div>会话状态</div> }));

const room = {
  roomId: "collab-room-001",
  zone: "collab-room",
  roomNumber: 1,
  displayName: "协作室-001",
  memberCount: 7,
  capacity: 10 as const,
  isFull: false,
  isMember: false,
  nextAvailableRoomId: null,
};

describe("public chat page", () => {
  beforeEach(() => {
    getServerSession.mockResolvedValue({
      status: "authenticated",
      session: { token: "session_student-1", user: { id: "student-1", role: "student", displayName: "Lin" } },
    });
    getPublicRoomsSafe.mockResolvedValue({ data: [room], degraded: false });
    getPublicRoomDetail.mockResolvedValue(null);
  });

  it("renders public collaboration rooms for an authenticated user", async () => {
    render(await PublicChatPage({ searchParams: Promise.resolve({ query: "001" }) }));

    expect(screen.getByRole("heading", { name: "公共交流区" })).toBeInTheDocument();
    expect(screen.getByText("协作室-001")).toBeInTheDocument();
    expect(getPublicRoomsSafe).toHaveBeenCalledWith("collab-room", "001", "session_student-1");
  });

  it("renders an explicit degraded empty state instead of fake occupancy", async () => {
    getPublicRoomsSafe.mockResolvedValue({ data: [], degraded: true });
    render(await PublicChatPage({}));

    expect(screen.getByText("公共协作室数据暂不可达，当前显示安全空态。")).toBeInTheDocument();
    expect(screen.getByText("当前没有可展示的公共协作室。")).toBeInTheDocument();
  });
});
