import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  WorldShell,
  buildWorldDashboardMetrics,
  canControlOwnAvatar,
  emitAvatarMoveWithReconnect,
  syncWorldScene,
} from "./world-shell";
import type { DestroyableGame } from "./phaser-scene";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
  }),
}));

describe("WorldShell", () => {
  it("lets both teachers and students load their controllable avatar", () => {
    expect(canControlOwnAvatar("teacher")).toBe(true);
    expect(canControlOwnAvatar("student")).toBe(true);
    expect(canControlOwnAvatar(undefined)).toBe(false);
  });

  it("reconnects a dropped realtime socket before sending a move", () => {
    const listeners = new Map<string, () => void>();
    const socket = {
      connected: false,
      connect: vi.fn(),
      emit: vi.fn(),
      once: vi.fn((event: string, listener: () => void) => {
        listeners.set(event, listener);
      }),
      off: vi.fn((event: string) => {
        listeners.delete(event);
      }),
    };
    const onAck = vi.fn();
    const command = {
      commandId: "reconnect-move",
      zone: "lobby" as const,
      targetX: 420,
      targetY: 320,
    };

    emitAvatarMoveWithReconnect(socket as never, command, onAck);

    expect(socket.connect).toHaveBeenCalledTimes(1);
    expect(socket.emit).not.toHaveBeenCalled();

    socket.connected = true;
    listeners.get("connect")?.();

    expect(socket.emit).toHaveBeenCalledWith("avatar:move", command, onAck);
    expect(onAck).not.toHaveBeenCalled();
  });

  it("counts unique online accounts for the lobby dashboard", () => {
    const metrics = buildWorldDashboardMetrics(5, [
      { studentId: "student-1", status: "online" },
      { studentId: "student-1", status: "working" },
      { studentId: "teacher-1", status: "online" },
      { studentId: "student-offline", status: "offline" },
    ] as never);

    expect(metrics).toEqual({ currentDay: 5, onlineCount: 2 });
  });

  it("renders the mount point and floating controls", () => {
    render(<WorldShell />);

    const mount = screen.getByLabelText("像素世界画布");
    expect(mount).toBeInTheDocument();
    expect(mount.closest("section")).toHaveAttribute("data-hud-safe-top", "56");
    expect(mount.closest("section")).toHaveAttribute("data-hud-safe-bottom", "72");
    expect(screen.getByLabelText("任务日志")).toBeInTheDocument();
    expect(screen.getByText("世界加载中...")).toBeInTheDocument();
    expect(
      within(screen.getByLabelText("世界工具栏")).getByRole("link", { name: /工会/ }),
    ).toHaveAttribute("href", "/guilds");
  });

  it("shows the server-assigned lobby instance", () => {
    render(<WorldShell initialInstanceLabel="2区" />);

    expect(screen.getByRole("tab", { name: "🏢 工作室大厅 · 2区" })).toBeInTheDocument();
    expect(screen.getByLabelText("像素世界画布").closest("section")).toHaveAttribute(
      "data-public-instance",
      "2区",
    );
  });

  it("renders five zone tab buttons", () => {
    render(<WorldShell />);

    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(5);
  });

  it("exposes the dojo HUD theme through the accessible world shell", () => {
    render(<WorldShell />);

    const section = screen.getByLabelText("像素世界画布").closest("section");
    expect(section).toHaveAttribute("data-hud-theme", "pixel-dojo");
    expect(section?.style.getPropertyValue("--world-hud-focus")).toBe("#f2c46d");

    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      expect.stringContaining("工作室大厅"),
      expect.stringContaining("工位区"),
      expect.stringContaining("协作室"),
      expect.stringContaining("评审区"),
      expect.stringContaining("Agent 实验室"),
    ]);
    expect(tabs.filter((tab) => tab.getAttribute("aria-selected") === "true")).toHaveLength(1);
    expect(screen.getByLabelText("像素世界画布")).toHaveAttribute("aria-label", "像素世界画布");
  });

  it("defaults to lobby zone selected", () => {
    render(<WorldShell />);

    const tabs = screen.getAllByRole("tab");
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");
    expect(tabs[0].textContent).toContain("工作室大厅");
  });

  it("opens the requested public collaboration zone", () => {
    render(
      <WorldShell
        initialZone="collab-room"
        canEnterCollabRoom
        collabRoomLabel="Morning Forge"
      />
    );

    expect(screen.getByRole("tab", { name: "🤝 协作室" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByLabelText("像素世界画布").closest("section")).toHaveAttribute(
      "data-active-zone",
      "collab-room",
    );
  });

  it("opens the public Agent Lab zone without guild membership", () => {
    render(<WorldShell initialZone="agent-lab" />);

    expect(screen.getByRole("tab", { name: /Agent 实验室/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByLabelText("像素世界画布").closest("section")).toHaveAttribute(
      "data-active-zone",
      "agent-lab",
    );
  });

  it("opens the public collaboration room without a guild", () => {
    render(<WorldShell initialZone="collab-room" />);

    expect(screen.getByRole("tab", { name: /协作室/ })).toBeEnabled();
    expect(screen.getByRole("tab", { name: /协作室/ })).not.toHaveAttribute("title");
    expect(screen.getByLabelText("像素世界画布").closest("section")).toHaveAttribute(
      "data-active-zone",
      "collab-room",
    );
    expect(screen.getByRole("link", { name: "💬 公共交流" })).toHaveAttribute("href", "/chat/public");
  });

  it("keeps every zone in the same compact top HUD layout", () => {
    render(<WorldShell />);

    const navigation = screen.getByRole("tablist");
    expect(navigation).toHaveAttribute("data-layout", "compact-top");
    expect(navigation.closest("section")).toHaveAttribute("data-active-zone", "lobby");

    fireEvent.click(screen.getByRole("tab", { name: /工位区/ }));

    expect(navigation).toHaveAttribute("data-layout", "compact-top");
    expect(navigation.closest("section")).toHaveAttribute("data-active-zone", "workstations");
    expect(navigation).toHaveClass("world-zone-nav");
    expect(screen.getByLabelText("世界工具栏")).toHaveClass("world-toolbar");
  });

  it("announces a short scene transition when switching zones", () => {
    render(<WorldShell />);

    fireEvent.click(screen.getByRole("tab", { name: /工位区/ }));

    const transition = screen.getByRole("status", { name: "场景切换中" });
    expect(transition).toHaveAttribute("data-transition-state", "switching");
    expect(transition).toHaveTextContent("进入工位区");
  });

  it("marks the HUD as responsive so narrow screens can keep the canvas unobstructed", () => {
    render(<WorldShell />);

    const section = screen.getByLabelText("像素世界画布").closest("section");
    expect(section).toHaveAttribute("data-hud-layout", "responsive");
    expect(screen.getByRole("tablist")).toHaveAttribute("data-overflow", "scroll");
  });

  it("lets the user collapse the quest log from inside the open panel", () => {
    render(<WorldShell />);

    fireEvent.click(screen.getByRole("button", { name: "📋 任务日志" }));

    const panel = screen.getByRole("region", { name: "任务日志" });
    expect(panel).toHaveAttribute("aria-hidden", "false");

    fireEvent.click(screen.getByRole("button", { name: "收起任务日志" }));
    expect(panel).toHaveAttribute("aria-hidden", "true");
  });

  it("syncs Phaser scene to the selected zone", () => {
    const activeScenes = new Set(["lobby"]);
    const stop = vi.fn((key: string) => activeScenes.delete(key));
    const start = vi.fn((key: string) => activeScenes.add(key));
    const game = {
      scene: {
        isActive: (key: string) => activeScenes.has(key),
        stop,
        start,
        getScene: vi.fn(),
      },
    } as unknown as DestroyableGame;

    const nextScene = syncWorldScene(game, "lobby", "workstations");

    expect(nextScene).toBe("workstations");
    expect(stop).toHaveBeenCalledWith("lobby");
    expect(start).toHaveBeenCalledWith("workstations");
  });

  it("starts selected scene if React state changed before Phaser was ready", () => {
    const activeScenes = new Set<string>();
    const start = vi.fn((key: string) => activeScenes.add(key));
    const game = {
      scene: {
        isActive: (key: string) => activeScenes.has(key),
        stop: vi.fn(),
        start,
        getScene: vi.fn(),
      },
    } as unknown as DestroyableGame;

    const nextScene = syncWorldScene(game, "workstations", "workstations");

    expect(nextScene).toBe("workstations");
    expect(game.scene.stop).not.toHaveBeenCalled();
    expect(start).toHaveBeenCalledWith("workstations");
  });
});
