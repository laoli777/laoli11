import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { requestGuildJoin } from "../../lib/api-client";
import { GuildPanel } from "./guild-panel";

const refreshMock = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock })
}));

vi.mock("../../lib/api-client", () => ({
  requestGuildJoin: vi.fn()
}));

describe("GuildPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.setItem(
      "agent-guild-session",
      JSON.stringify({
        token: "session-student",
        user: { id: "student-4", role: "student", displayName: "New One" }
      })
    );
  });

  it("renders real guild summary cards", () => {
    render(
      <GuildPanel
        guilds={[
          {
            id: "guild-1",
            name: "Morning Forge",
            memberCount: 3,
            collaborationPoints: 12
          },
          {
            id: "guild-2",
            name: "Night Owls",
            memberCount: 2,
            collaborationPoints: 8
          }
        ]}
      />
    );

    expect(screen.getByRole("heading", { name: "工会大厅" })).toBeInTheDocument();
    expect(screen.getByText("Morning Forge")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText("12")).toBeInTheDocument();
    expect(screen.getByText("Night Owls")).toBeInTheDocument();
  });

  it("lets a student request to join a ranked guild", async () => {
    vi.mocked(requestGuildJoin).mockResolvedValue({} as never);
    render(
      <GuildPanel
        canRequestJoin
        guilds={[{
          id: "guild-1",
          name: "Morning Forge",
          rank: 1,
          memberCount: 3,
          collaborationPoints: 12,
          viewerMembership: null,
          viewerJoinRequest: null
        }]}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "申请加入" }));

    await waitFor(() => {
      expect(requestGuildJoin).toHaveBeenCalledWith("guild-1", "session-student");
    });
    expect(await screen.findByRole("button", { name: "等待会长审批" })).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("等待会长审批");
  });
});
