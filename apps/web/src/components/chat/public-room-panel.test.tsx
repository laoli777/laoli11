import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PublicRoomPanel } from "./public-room-panel";

const getPublicRoomsSafe = vi.hoisted(() => vi.fn());
const joinPublicRoom = vi.hoisted(() => vi.fn());
const leavePublicRoom = vi.hoisted(() => vi.fn());
const getPublicRoomDetail = vi.hoisted(() => vi.fn());

vi.mock("../../lib/api-client", () => ({
  getPublicRoomsSafe,
  joinPublicRoom,
  leavePublicRoom,
  getPublicRoomDetail,
}));

vi.mock("../../lib/session", () => ({
  loadSession: () => ({ token: "session_student-1", user: { id: "student-1" } }),
}));

const availableRoom = {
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

describe("PublicRoomPanel", () => {
  it("renders the backend room occupancy and sends a numbered search", async () => {
    getPublicRoomsSafe.mockResolvedValue({ data: [availableRoom], degraded: false });
    render(<PublicRoomPanel initialRooms={[availableRoom]} />);

    expect(screen.getByText("协作室-001")).toBeInTheDocument();
    expect(screen.getByText("7/10")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("按编号搜索协作室"), { target: { value: "001" } });
    fireEvent.click(screen.getByRole("button", { name: "搜索" }));

    await waitFor(() => {
      expect(getPublicRoomsSafe).toHaveBeenCalledWith("collab-room", "001", "session_student-1");
    });
  });

  it("joins an available room only after the server confirms membership", async () => {
    joinPublicRoom.mockResolvedValue({
      room: { ...availableRoom, isMember: true, memberCount: 8 },
      nextAvailableRoomId: null,
      nextAvailableRoom: null,
    });
    getPublicRoomDetail.mockResolvedValue({ room: { ...availableRoom, isMember: true, memberCount: 8 }, members: [] });
    render(<PublicRoomPanel initialRooms={[availableRoom]} />);

    fireEvent.click(screen.getByRole("button", { name: "加入协作室-001" }));

    await waitFor(() => {
      expect(joinPublicRoom).toHaveBeenCalledWith("collab-room-001", "session_student-1");
      expect(screen.getByText("已在协作室-001")).toBeInTheDocument();
      expect(screen.getByText("8/10")).toBeInTheDocument();
    });
  });

  it("keeps a full room disabled and points to the backend-provided next room", () => {
    render(
      <PublicRoomPanel
        initialRooms={[{
          ...availableRoom,
          memberCount: 10,
          isFull: true,
          nextAvailableRoomId: "collab-room-002",
        }]}
      />,
    );

    expect(screen.getByRole("button", { name: "协作室-001 已满" })).toBeDisabled();
    expect(screen.getByText("可加入协作室-002")).toBeInTheDocument();
  });

  it("does not change displayed occupancy when the server rejects a full-room join", async () => {
    joinPublicRoom.mockRejectedValue(Object.assign(new Error("当前协作室已满"), {
      code: "ROOM_FULL",
      nextAvailableRoomId: "collab-room-002",
    }));
    render(<PublicRoomPanel initialRooms={[availableRoom]} />);

    fireEvent.click(screen.getByRole("button", { name: "加入协作室-001" }));

    await waitFor(() => {
      expect(screen.getByText("协作室-001 已满，请加入协作室-002。")).toBeInTheDocument();
    });
    expect(screen.getByText("7/10")).toBeInTheDocument();
  });
});
