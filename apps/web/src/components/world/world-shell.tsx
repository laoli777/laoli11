"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { io } from "socket.io-client";
import {
  createWorldGame,
  PIXEL_WORLD_MOUNT_ID,
  ZONE_SCENE_KEYS,
  type DestroyableGame,
  type WorldGameInitialState,
} from "./phaser-scene";
import { ZONE_DEFS, type NpcDef, type ZoneId } from "./zone-config";
import { NpcDialog } from "./npc-dialog";
import {
  fetchAgentAvatarWithToken,
  fetchAgentAvatarsSafe,
  fetchAgentAvatarsSafeWithToken,
  fetchMyAgentAvatarWithToken,
  getQuestListSafe,
  moveMyAgentToZone,
  type AgentAvatar,
  type AgentZone,
  type QuestSummary,
} from "../../lib/api-client";
import type {
  AvatarMoveAck,
  AvatarMoveCommand,
  AvatarMovement,
} from "contracts";
import { toDayLabel } from "../../lib/format";
import { clearSession, loadSession } from "../../lib/session";
import { WORLD_HUD_CSS_VARS, WORLD_HUD_SAFE_AREAS } from "./world-hud";
import { getRealtimeUrl } from "../../lib/realtime-url";
import {
  buildOfficeZoneRuntimeSnapshot,
  type OfficeDataState,
  type OfficeReviewMetrics,
} from "./office-zone-runtime";

/** Find an NPC definition by id across all zones. */
function findNpcById(npcId: string): { npc: NpcDef; zoneId: string } | undefined {
  for (const zone of ZONE_DEFS) {
    const npc = zone.npcs.find((n) => n.id === npcId);
    if (npc) return { npc, zoneId: zone.id };
  }
  return undefined;
}

function toQuestStatusLabel(status: QuestSummary["status"]): string {
  if (status === "completed") return "已完成";
  if (status === "open") return "进行中";
  return "未解锁";
}

const floatBtn: React.CSSProperties = {
  minHeight: 34,
  padding: "7px 11px",
  border: "1px solid color-mix(in srgb, var(--world-hud-parchment) 28%, transparent)",
  borderRadius: "4px",
  background: "linear-gradient(180deg, color-mix(in srgb, var(--world-hud-indigo) 90%, var(--world-hud-water)), color-mix(in srgb, var(--world-hud-cedar-dark) 88%, var(--world-hud-indigo)))",
  color: "var(--world-hud-parchment)",
  cursor: "pointer",
  fontSize: "12px",
  fontWeight: 700,
  textDecoration: "none",
  boxShadow: "0 3px 0 color-mix(in srgb, var(--world-hud-cedar-dark) 80%, transparent), inset 0 1px 0 rgba(255,255,255,.08)",
  backdropFilter: "blur(8px)",
  transition: "transform 120ms ease, border-color 120ms ease, color 120ms ease",
};

export function syncWorldScene(
  game: DestroyableGame,
  currentSceneKey: string,
  nextZoneId: ZoneId,
): string {
  const nextKey = ZONE_SCENE_KEYS[nextZoneId];

  if (currentSceneKey !== nextKey && game.scene.isActive(currentSceneKey)) {
    game.scene.stop(currentSceneKey);
  }

  if (!game.scene.isActive(nextKey)) {
    game.scene.start(nextKey);
  }

  return nextKey;
}

export const WORLD_SCENE_TRANSITION_MS = 260;

type WorldShellProps = {
  initialZone?: ZoneId;
  currentDay?: number;
  initialInstanceLabel?: string;
  initialDataDegraded?: boolean;
  initialReviewMetrics?: OfficeReviewMetrics | null;
  collabRoomLabel?: string;
  canEnterCollabRoom?: boolean;
};

export function buildWorldDashboardMetrics(
  currentDay: number,
  avatars: AgentAvatar[],
): NonNullable<WorldGameInitialState["dashboard"]> {
  const onlineUserIds = new Set(
    avatars
      .filter((avatar) => avatar.status !== "offline")
      .map((avatar) => avatar.studentId),
  );
  return {
    currentDay: Number.isFinite(currentDay)
      ? Math.max(1, Math.trunc(currentDay))
      : 1,
    onlineCount: onlineUserIds.size,
  };
}

export function canControlOwnAvatar(
  role: "teacher" | "student" | undefined,
): boolean {
  return role === "teacher" || role === "student";
}

export function emitAvatarMoveWithReconnect(
  socket: ReturnType<typeof io> | undefined,
  command: AvatarMoveCommand,
  onAck: (ack: AvatarMoveAck) => void,
  reconnectWaitMs = 5_000,
) {
  if (!socket) {
    onAck({ accepted: false, reason: "authentication_required" });
    return;
  }

  const emitMove = () => socket.emit("avatar:move", command, onAck);
  if (socket.connected) {
    emitMove();
    return;
  }

  let settled = false;
  const onConnect = () => {
    if (settled) return;
    settled = true;
    clearTimeout(timeout);
    socket.off("connect", onConnect);
    emitMove();
  };
  const timeout = setTimeout(() => {
    if (settled) return;
    settled = true;
    socket.off("connect", onConnect);
    onAck({ accepted: false, reason: "authentication_required" });
  }, reconnectWaitMs);

  socket.once("connect", onConnect);
  socket.connect();
}

function syncWorldDashboard(
  game: DestroyableGame,
  currentDay: number,
  avatars: AgentAvatar[],
) {
  const metrics = buildWorldDashboardMetrics(currentDay, avatars);
  game.registry.set("world-dashboard", metrics);
  game.registry.events.emit("world-dashboard-changed", metrics);
}

function syncOfficeZoneRuntime(
  game: DestroyableGame,
  input: {
    currentDay: number;
    avatars: AgentAvatar[];
    quests: QuestSummary[];
    controlledStudentId?: string | null;
    dataState: OfficeDataState;
    teacherReviewMetrics?: OfficeReviewMetrics | null;
  },
) {
  const snapshot = buildOfficeZoneRuntimeSnapshot(input);
  game.registry.set("office-zone-runtime", snapshot);
  game.registry.events.emit("office-zone-runtime-changed", snapshot);
}

export function WorldShell({
  initialZone = "lobby",
  currentDay = 1,
  initialInstanceLabel = "",
  initialDataDegraded = false,
  initialReviewMetrics = null,
  collabRoomLabel,
  canEnterCollabRoom = false,
}: WorldShellProps = {}) {
  const router = useRouter();
  const startingZone = initialZone === "collab-room" && !canEnterCollabRoom
    ? "lobby"
    : initialZone;
  const [activeZone, setActiveZone] = useState<ZoneId>(startingZone);
  const [questLogOpen, setQuestLogOpen] = useState(false);
  const [activeNpc, setActiveNpc] = useState<string | null>(null);
  const [isSwitching, setIsSwitching] = useState(false);
  const [quests, setQuests] = useState<QuestSummary[]>([]);
  const [gameReady, setGameReady] = useState(false);
  const [publicInstanceLabel, setPublicInstanceLabel] = useState(initialInstanceLabel);
  const [studentId, setStudentId] = useState("student-1");
  const [privateAvatar, setPrivateAvatar] = useState<AgentAvatar | null>();
  const [privateAvatarDegraded, setPrivateAvatarDegraded] = useState(false);
  const gameRef = useRef<DestroyableGame | undefined>(undefined);
  const socketRef = useRef<ReturnType<typeof io> | undefined>(undefined);
  const currentSceneRef = useRef<string>(ZONE_SCENE_KEYS[startingZone]);
  const transitionTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const avatarsRef = useRef<AgentAvatar[]>([]);
  const questsRef = useRef<QuestSummary[]>([]);
  const avatarDataStateRef = useRef<OfficeDataState>(initialDataDegraded ? "degraded" : "live");
  const questDataStateRef = useRef<OfficeDataState>(initialDataDegraded ? "degraded" : "live");
  const activeZoneRef = useRef<ZoneId>(startingZone);
  const controlledAgentIdRef = useRef<string | null>(null);
  const currentDayRef = useRef(currentDay);
  currentDayRef.current = currentDay;

  useEffect(() => () => {
    if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current);
  }, []);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST", credentials: "include" }).catch(() => undefined);
    clearSession();
    router.push("/login");
  };

  // Fetch quest data
  useEffect(() => {
    if (process.env.NODE_ENV === "test") return;

    const session = loadSession();
    const token = session?.token;
    if (session) {
      setStudentId(session.user.id);
      controlledAgentIdRef.current = session.user.id;
      void moveMyAgentToZone(startingZone as AgentZone, token ?? "").catch(() => undefined);
    }
    getQuestListSafe(token).then(({ data, degraded }) => {
      questsRef.current = data;
      questDataStateRef.current = degraded ? "degraded" : "live";
      setQuests(data);
      const game = gameRef.current;
      if (game) {
        syncOfficeZoneRuntime(game, {
          currentDay: currentDayRef.current,
          avatars: avatarsRef.current,
          quests: data,
          controlledStudentId: controlledAgentIdRef.current,
          dataState: avatarDataStateRef.current === "degraded" || degraded ? "degraded" : "live",
          teacherReviewMetrics: initialReviewMetrics,
        });
      }
    }).catch(() => {
      questDataStateRef.current = "degraded";
    });
  }, []);

  // Fetch agent avatars from REST API and sync into Phaser registry
  useEffect(() => {
    if (process.env.NODE_ENV === "test") {
      return;
    }

    let disposed = false;

    async function loadAvatars() {
      const session = loadSession();
      const token = session?.token;

      const [avatarResult, ownResult] = await Promise.all([
        token
          ? fetchAgentAvatarsSafeWithToken(token)
          : fetchAgentAvatarsSafe(),
        canControlOwnAvatar(session?.user.role)
          ? fetchMyAgentAvatarWithToken(token ?? "")
              .then((avatar) => ({ avatar, degraded: false }))
              .catch(() => ({ avatar: null, degraded: true }))
          : Promise.resolve({ avatar: null, degraded: false }),
      ]);
      if (disposed) return;

      const { avatars } = avatarResult;
      avatarDataStateRef.current = avatarResult.degraded ? "degraded" : "live";

      const ownAvatar = ownResult.avatar
        ? { ...ownResult.avatar, currentZone: activeZoneRef.current }
        : null;
      setPrivateAvatar(ownAvatar);
      setPrivateAvatarDegraded(ownResult.degraded);
      const normalizedAvatars = [
        ...avatars.filter((avatar) => avatar.studentId !== session?.user.id),
        ...(ownAvatar ? [ownAvatar] : []),
      ];
      avatarsRef.current = normalizedAvatars;

      const game = gameRef.current;
      if (game) {
        game.registry.set("agent-avatars", normalizedAvatars);
        syncWorldDashboard(game, currentDayRef.current, normalizedAvatars);
        syncOfficeZoneRuntime(game, {
          currentDay: currentDayRef.current,
          avatars: normalizedAvatars,
          quests: questsRef.current,
          controlledStudentId: session?.user.id ?? null,
          dataState: avatarResult.degraded || questDataStateRef.current === "degraded" ? "degraded" : "live",
          teacherReviewMetrics: initialReviewMetrics,
        });
        game.registry.set("controlled-agent-id", session?.user.id ?? null);
        game.registry.events.emit("agent-state-changed", {
          studentId: "__refresh__",
          status: "online",
          zone: undefined,
        });
      }
    }

    void loadAvatars();

    // REST is only a safety calibration path. Give every client a different
    // 30-60 second cadence so a classroom does not stampede the API together.
    let pollTimer: ReturnType<typeof setTimeout> | undefined;
    const schedulePoll = () => {
      if (disposed) return;
      pollTimer = setTimeout(() => {
        void loadAvatars().finally(schedulePoll);
      }, 30_000 + Math.floor(Math.random() * 30_001));
    };
    schedulePoll();

    // WebSocket connection for real-time agent status updates
    let socket: ReturnType<typeof io> | undefined;
    try {
      const session = loadSession();
      const token = session?.token;

      socket = io(getRealtimeUrl(), {
        transports: ["websocket"],
        autoConnect: true,
        reconnection: true,
        reconnectionAttempts: Infinity,
        auth: token ? { token } : undefined,
        withCredentials: true,
      });
      socketRef.current = socket;

      socket.on("connect", () => {
        const rememberInstance = (ack?: { instanceLabel?: string }) => {
          if (ack?.instanceLabel) setPublicInstanceLabel(ack.instanceLabel);
        };
        socket?.emit("zone:subscribe", { zone: "main_city" }, rememberInstance);
        for (const zone of ZONE_DEFS) {
          socket?.emit("zone:subscribe", { zone: zone.id }, rememberInstance);
        }
        // The server marks this user online during the handshake, before this
        // client has joined the public-hall room. Reload once after connect so
        // the user's own avatar is visible immediately instead of waiting for
        // the polling fallback.
        void loadAvatars();
      });

      socket.on("presence:update", (payload: {
        userId: string;
        state: "online" | "offline";
      }) => {
        const applyPresence = async () => {
          const game = gameRef.current;
          if (!game) return;

          if (payload.state === "offline") {
            const next = avatarsRef.current.filter(
              (avatar) => avatar.studentId !== payload.userId
            );
            avatarsRef.current = next;
            game.registry.set("agent-avatars", next);
            syncWorldDashboard(game, currentDayRef.current, next);
            syncOfficeZoneRuntime(game, {
              currentDay: currentDayRef.current,
              avatars: next,
              quests: questsRef.current,
              controlledStudentId: controlledAgentIdRef.current,
              dataState: avatarDataStateRef.current === "degraded" || questDataStateRef.current === "degraded" ? "degraded" : "live",
              teacherReviewMetrics: initialReviewMetrics,
            });
            game.registry.events.emit("agent-state-changed", {
              studentId: payload.userId,
              status: "offline",
              zone: undefined,
            });
            return;
          }

          if (payload.userId === controlledAgentIdRef.current) {
            await loadAvatars();
            return;
          }

          if (!token) return;
          const avatar = await fetchAgentAvatarWithToken(payload.userId, token);
          if (disposed) return;
          const existed = avatarsRef.current.some(
            (item) => item.studentId === avatar.studentId
          );
          const next = [
            ...avatarsRef.current.filter(
              (item) => item.studentId !== avatar.studentId
            ),
            avatar,
          ];
          avatarsRef.current = next;
          game.registry.set("agent-avatars", next);
          syncWorldDashboard(game, currentDayRef.current, next);
          syncOfficeZoneRuntime(game, {
            currentDay: currentDayRef.current,
            avatars: next,
            quests: questsRef.current,
            controlledStudentId: controlledAgentIdRef.current,
            dataState: avatarDataStateRef.current === "degraded" || questDataStateRef.current === "degraded" ? "degraded" : "live",
            teacherReviewMetrics: initialReviewMetrics,
          });
          game.registry.events.emit("agent-state-changed", {
            studentId: existed ? avatar.studentId : "__refresh__",
            status: avatar.status,
            zone: avatar.currentZone,
          });
        };

        void applyPresence().catch(() => {
          // The randomized REST calibration will repair a missed delta.
        });
      });

      socket.on("agent-status:update", (payload: {
        studentId: string;
        displayName: string;
        status: string;
        currentZone: string;
        activitySummary: string;
      }) => {
        const game = gameRef.current;
        if (!game) return;

        // Update avatar data in the registry
        const current = avatarsRef.current;
        const locked = payload.status === "working" || payload.status === "reviewing";
        const movementLockReason: AgentAvatar["movementLockReason"] = locked
          ? payload.status === "reviewing" ? "reviewing" : "task_running"
          : null;
        const updated = current.map((a) =>
          a.studentId === payload.studentId
            ? {
                ...a,
                status: payload.status as AgentAvatar["status"],
                activitySummary: payload.activitySummary,
                movementLocked: locked,
                movementLockReason,
              }
            : a,
        );
        avatarsRef.current = updated;
        game.registry.set("agent-avatars", updated);
        syncOfficeZoneRuntime(game, {
          currentDay: currentDayRef.current,
          avatars: updated,
          quests: questsRef.current,
          controlledStudentId: controlledAgentIdRef.current,
          dataState: avatarDataStateRef.current === "degraded" || questDataStateRef.current === "degraded" ? "degraded" : "live",
          teacherReviewMetrics: initialReviewMetrics,
        });
        if (payload.studentId === controlledAgentIdRef.current) {
          const ownAvatar = updated.find((avatar) => avatar.studentId === payload.studentId);
          setPrivateAvatar(ownAvatar ?? null);
        }

        // Notify Phaser scene to re-render
        game.registry.events.emit("agent-state-changed", {
          studentId: payload.studentId,
          status: payload.status,
          zone: payload.currentZone,
        });
      });

      socket.on("avatar:movement", (movement: AvatarMovement) => {
        const updated = avatarsRef.current.map((avatar) =>
          avatar.studentId === movement.studentId
            ? {
                ...avatar,
                currentZone: movement.zone,
                position: {
                  zone: movement.zone,
                  x: movement.targetX,
                  y: movement.targetY,
                  facing: movement.facing,
                  revision: movement.revision,
                  updatedAt: movement.updatedAt,
                },
              }
            : avatar,
        );
        avatarsRef.current = updated;
        if (movement.studentId === controlledAgentIdRef.current) {
          const ownAvatar = updated.find((avatar) => avatar.studentId === movement.studentId);
          if (ownAvatar) setPrivateAvatar(ownAvatar);
        }
        const game = gameRef.current;
        if (!game) return;
        game.registry.set("agent-avatars", updated);
        syncOfficeZoneRuntime(game, {
          currentDay: currentDayRef.current,
          avatars: updated,
          quests: questsRef.current,
          controlledStudentId: controlledAgentIdRef.current,
          dataState: avatarDataStateRef.current === "degraded" || questDataStateRef.current === "degraded" ? "degraded" : "live",
          teacherReviewMetrics: initialReviewMetrics,
        });
        game.registry.events.emit("avatar-movement", movement);
      });
    } catch {
      // WebSocket connection failed — REST polling remains active
    }

    return () => {
      disposed = true;
      if (pollTimer) clearTimeout(pollTimer);
      socket?.disconnect();
      if (socketRef.current === socket) socketRef.current = undefined;
    };
  }, []);

  useEffect(() => {
    if (process.env.NODE_ENV === "test") {
      return;
    }

    let disposed = false;

    async function bootWorld() {
      const initialScene = currentSceneRef.current;
      const sendAvatarMove = (
        command: AvatarMoveCommand,
        onAck: (ack: AvatarMoveAck) => void,
      ) => {
        emitAvatarMoveWithReconnect(socketRef.current, command, onAck);
      };
      const nextGame = await createWorldGame(
        PIXEL_WORLD_MOUNT_ID,
        initialScene,
        {
          controlledAgentId: controlledAgentIdRef.current,
          avatars: avatarsRef.current,
          avatarMoveSender: sendAvatarMove,
          dashboard: buildWorldDashboardMetrics(
            currentDayRef.current,
            avatarsRef.current,
          ),
          officeRuntime: buildOfficeZoneRuntimeSnapshot({
            currentDay: currentDayRef.current,
            avatars: avatarsRef.current,
            quests: questsRef.current,
            controlledStudentId: controlledAgentIdRef.current,
            dataState: avatarDataStateRef.current === "degraded" || questDataStateRef.current === "degraded" ? "degraded" : "live",
            teacherReviewMetrics: initialReviewMetrics,
          }),
        },
      );

      if (disposed) {
        nextGame.destroy(true);
        return;
      }

      gameRef.current = nextGame;
      nextGame.registry.set("controlled-agent-id", controlledAgentIdRef.current);
      nextGame.registry.set("avatar-move-sender", sendAvatarMove);
      syncOfficeZoneRuntime(nextGame, {
        currentDay: currentDayRef.current,
        avatars: avatarsRef.current,
        quests: questsRef.current,
        controlledStudentId: controlledAgentIdRef.current,
        dataState: avatarDataStateRef.current === "degraded" || questDataStateRef.current === "degraded" ? "degraded" : "live",
        teacherReviewMetrics: initialReviewMetrics,
      });
      setGameReady(true);

      // Sync already-fetched avatars into the game registry
      if (avatarsRef.current.length > 0) {
        nextGame.registry.set("agent-avatars", avatarsRef.current);
      }

      // Listen for NPC click events from Phaser scenes
      nextGame.registry.events.on("npc-clicked", (npcId: string) => {
        setActiveNpc(npcId);
      });
    }

    void bootWorld();

    return () => {
      disposed = true;
      setGameReady(false);
      if (gameRef.current) {
        gameRef.current.registry.events.removeAllListeners("npc-clicked");
        gameRef.current.registry.events.removeAllListeners("agent-state-changed");
        gameRef.current.registry.events.removeAllListeners("avatar-movement");
      }
      gameRef.current?.destroy(true);
    };
  }, []);

  useEffect(() => {
    const game = gameRef.current;
    if (!game || !gameReady) return;
    syncWorldDashboard(game, currentDay, avatarsRef.current);
    syncOfficeZoneRuntime(game, {
      currentDay,
      avatars: avatarsRef.current,
      quests: questsRef.current,
      controlledStudentId: controlledAgentIdRef.current,
      dataState: avatarDataStateRef.current === "degraded" || questDataStateRef.current === "degraded" ? "degraded" : "live",
      teacherReviewMetrics: initialReviewMetrics,
    });
  }, [currentDay, gameReady]);

  useEffect(() => {
    if (process.env.NODE_ENV === "test") {
      return;
    }

    const game = gameRef.current;
    if (!game || !gameReady) return;

    currentSceneRef.current = syncWorldScene(
      game,
      currentSceneRef.current,
      activeZone,
    );
  }, [activeZone, gameReady]);

  function switchZone(zoneId: ZoneId) {
    if (isSwitching) return;
    if (zoneId === "collab-room" && !canEnterCollabRoom) {
      router.push("/guilds");
      return;
    }

    activeZoneRef.current = zoneId;
    const controlledAgentId = controlledAgentIdRef.current;
    if (controlledAgentId) {
      avatarsRef.current = avatarsRef.current.map((avatar) =>
        avatar.studentId === controlledAgentId
          ? { ...avatar, currentZone: zoneId }
          : avatar,
      );
      const ownAvatar = avatarsRef.current.find(
        (avatar) => avatar.studentId === controlledAgentId,
      );
      if (ownAvatar) setPrivateAvatar(ownAvatar);
      gameRef.current?.registry.set("agent-avatars", avatarsRef.current);
      if (gameRef.current) {
        syncOfficeZoneRuntime(gameRef.current, {
          currentDay: currentDayRef.current,
          avatars: avatarsRef.current,
          quests: questsRef.current,
          controlledStudentId: controlledAgentId,
          dataState: avatarDataStateRef.current === "degraded" || questDataStateRef.current === "degraded" ? "degraded" : "live",
          teacherReviewMetrics: initialReviewMetrics,
        });
      }
      const session = loadSession();
      void moveMyAgentToZone(zoneId as AgentZone, session?.token ?? "").catch(
        () => undefined,
      );
    }

    const nextKey = ZONE_SCENE_KEYS[zoneId];
    const prevKey = currentSceneRef.current;
    if (prevKey === nextKey) return;

    const game = gameRef.current;
    if (!game) {
      setIsSwitching(true);
      setActiveZone(zoneId);
      currentSceneRef.current = ZONE_SCENE_KEYS[zoneId];
      if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = setTimeout(() => setIsSwitching(false), WORLD_SCENE_TRANSITION_MS);
      return;
    }

    setIsSwitching(true);

    currentSceneRef.current = syncWorldScene(game, prevKey, zoneId);
    setActiveZone(zoneId);

    if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current);
    transitionTimerRef.current = setTimeout(() => setIsSwitching(false), WORLD_SCENE_TRANSITION_MS);
  }

  return (
    <section
      data-active-zone={activeZone}
      data-public-instance={publicInstanceLabel}
      data-hud-theme="pixel-dojo"
      data-hud-layout="responsive"
      data-hud-safe-top={WORLD_HUD_SAFE_AREAS.top}
      data-hud-safe-bottom={WORLD_HUD_SAFE_AREAS.bottom}
      style={{
        ...WORLD_HUD_CSS_VARS,
        width: "100%",
        height: "100%",
        minHeight: 0,
        position: "relative",
        "--world-hud-safe-top": `${WORLD_HUD_SAFE_AREAS.top}px`,
        "--world-hud-safe-bottom": `${WORLD_HUD_SAFE_AREAS.bottom}px`,
      } as React.CSSProperties}
    >
      {/* Floating tab bar */}
      <div
        role="tablist"
        aria-label="世界区域导航"
        className="world-zone-nav"
        data-layout="compact-top"
        data-overflow="scroll"
        style={{
          position: "absolute",
          top: 8,
          left: "50%",
          // Keep the interactive zone tabs above the separate page-level
          // topbar. At common 1280px classroom displays their bounds overlap.
          zIndex: 30,
          display: "flex",
          justifyContent: "center",
          flexDirection: "row",
          maxWidth: "calc(100% - 220px)",
          overflowX: "auto",
          scrollbarWidth: "thin",
          gap: "4px",
          padding: "4px",
          background: "linear-gradient(180deg, color-mix(in srgb, var(--world-hud-indigo) 94%, var(--world-hud-water)), color-mix(in srgb, var(--world-hud-cedar-dark) 94%, var(--world-hud-indigo)))",
          border: "1px solid color-mix(in srgb, var(--world-hud-parchment) 35%, transparent)",
          borderRadius: "5px",
          transform: "translateX(-50%)",
          boxShadow: "0 4px 0 rgba(2,6,23,.72), 0 12px 30px rgba(0,0,0,.24), inset 0 1px 0 rgba(255,255,255,.08)",
          backdropFilter: "blur(8px)",
          pointerEvents: "none",
        }}
      >
        {ZONE_DEFS.map((zone) => (
          <button
            key={zone.id}
            id={`world-zone-tab-${zone.id}`}
            role="tab"
            aria-selected={activeZone === zone.id}
            aria-controls={PIXEL_WORLD_MOUNT_ID}
            onClick={() => switchZone(zone.id)}
            disabled={zone.id === "collab-room" && !canEnterCollabRoom}
            title={zone.id === "collab-room" && !canEnterCollabRoom ? "加入工会后开放私有协作室" : undefined}
            className="world-zone-tab"
            style={{
              pointerEvents: "auto",
              padding: "7px 12px",
              border:
                activeZone === zone.id
                  ? "1px solid color-mix(in srgb, var(--world-hud-parchment) 72%, transparent)"
                  : "1px solid color-mix(in srgb, var(--world-hud-parchment) 14%, transparent)",
              borderRadius: "3px",
              background:
                activeZone === zone.id
                  ? "linear-gradient(180deg, color-mix(in srgb, var(--world-hud-water) 78%, var(--world-hud-indigo)), color-mix(in srgb, var(--world-hud-indigo) 92%, var(--world-hud-cedar-dark)))"
                  : "rgba(4,8,18,0.46)",
              color: activeZone === zone.id ? "var(--world-hud-parchment)" : "var(--world-hud-muted)",
              cursor: zone.id === "collab-room" && !canEnterCollabRoom ? "not-allowed" : "pointer",
              opacity: zone.id === "collab-room" && !canEnterCollabRoom ? 0.58 : 1,
              fontSize: "14px",
              fontWeight: activeZone === zone.id ? "bold" : "normal",
              backdropFilter: "blur(8px)",
              boxShadow: activeZone === zone.id ? "inset 0 -2px 0 var(--world-hud-lantern)" : "none",
              transition: "background 120ms ease, color 120ms ease, transform 120ms ease",
            }}
          >
            {zone.emoji} {zone.id === "collab-room" && collabRoomLabel ? collabRoomLabel : zone.label}
            {zone.id === "lobby" && publicInstanceLabel
              ? ` · ${publicInstanceLabel}`
              : ""}
          </button>
        ))}
      </div>

      {isSwitching && (
        <div
          role="status"
          aria-label="场景切换中"
          aria-live="polite"
          data-transition-state="switching"
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 32,
            display: "grid",
            placeItems: "center",
            pointerEvents: "none",
            background: "linear-gradient(180deg, rgba(31,42,68,.2), rgba(31,42,68,.52))",
            color: "var(--world-hud-parchment)",
            textShadow: "0 2px 0 var(--world-hud-cedar-dark)",
            fontSize: 12,
            fontWeight: 800,
            letterSpacing: ".16em",
            animation: "world-scene-fade 260ms ease both",
          }}
        >
          进入{ZONE_DEFS.find((zone) => zone.id === activeZone)?.label ?? "新区域"}
        </div>
      )}

      {/* Floating toolbar — top right */}
      <div
        className="world-toolbar"
        aria-label="世界工具栏"
        style={{
          position: "absolute",
          top: 8,
          right: 16,
          zIndex: 10,
          display: "flex",
          gap: "8px",
          alignItems: "center",
        }}
      >
        <Link href="/guilds" className="world-hud-action world-guild-action" style={floatBtn}>
          🤝 工会
        </Link>
        <Link href="/agent-team" className="world-hud-action world-team-action" style={floatBtn}>
          🤖 战队
        </Link>
        <Link href="/teacher" className="world-hud-action world-course-action" style={floatBtn}>
          📚 课程
        </Link>
        <button onClick={() => void handleLogout()} className="world-hud-action world-logout-action" style={floatBtn}>
          🚪 退出
        </button>
      </div>

      {/* World channel floating button — bottom left */}
      <Link
        href="/chat"
        className="world-quick-action world-chat-action"
        style={{
          position: "absolute",
          bottom: 24,
          left: 24,
          zIndex: 10,
          padding: "10px 14px",
          background: "linear-gradient(180deg, color-mix(in srgb, var(--world-hud-water) 94%, var(--world-hud-indigo)), color-mix(in srgb, var(--world-hud-indigo) 96%, var(--world-hud-cedar-dark)))",
          border: "1px solid color-mix(in srgb, var(--world-hud-parchment) 50%, transparent)",
          borderRadius: "4px",
          color: "var(--world-hud-parchment)",
          cursor: "pointer",
          fontSize: "14px",
          fontWeight: "bold",
          textDecoration: "none",
          backdropFilter: "blur(8px)",
          boxShadow: "0 4px 0 rgba(2,36,54,.9), 0 10px 28px rgba(0,0,0,.22)",
          transition: "transform 120ms ease, filter 120ms ease",
        }}
      >
        💬 世界频道
      </Link>

      {/* Quest log floating button — bottom right */}
      <button
        onClick={() => setQuestLogOpen(!questLogOpen)}
        aria-expanded={questLogOpen}
        aria-controls="world-quest-log"
        className="world-quick-action world-quest-action"
        style={{
          position: "absolute",
          bottom: 24,
          right: 24,
          zIndex: 10,
          padding: "9px 14px",
          background: questLogOpen
            ? "color-mix(in srgb, var(--world-hud-vermilion) 90%, var(--world-hud-lantern))"
            : "color-mix(in srgb, var(--world-hud-indigo) 68%, transparent)",
          border: "1px solid color-mix(in srgb, var(--world-hud-parchment) 32%, transparent)",
          borderRadius: "4px",
          color: "var(--world-hud-parchment)",
          cursor: "pointer",
          fontSize: "14px",
          fontWeight: "bold",
          backdropFilter: "blur(8px)",
          boxShadow: "0 4px 0 rgba(2,6,23,.78), 0 10px 28px rgba(0,0,0,.22)",
          transition: "transform 120ms ease, filter 120ms ease",
        }}
      >
        📋 任务日志
      </button>

      {/* Quest log slide-out panel */}
      <div
        id="world-quest-log"
        role="region"
        aria-label="任务日志"
        aria-hidden={!questLogOpen}
        style={{
          position: "absolute",
          top: 0,
          right: 0,
          bottom: 0,
          width: "min(340px, 92vw)",
          background: "linear-gradient(180deg, color-mix(in srgb, var(--world-hud-indigo) 98%, var(--world-hud-cedar-dark)), color-mix(in srgb, var(--world-hud-cedar-dark) 98%, var(--world-hud-indigo)))",
          zIndex: 40,
          padding: "64px 16px 16px",
          transform: questLogOpen ? "translateX(0)" : "translateX(100%)",
          transition: "transform 0.3s ease",
          overflowY: "auto",
          color: "var(--world-hud-parchment)",
          borderLeft: "1px solid color-mix(in srgb, var(--world-hud-parchment) 28%, transparent)",
          boxShadow: "-18px 0 40px rgba(0,0,0,.38)",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            marginBottom: 16,
            paddingBottom: 12,
            borderBottom: "1px solid rgba(148,163,184,.16)",
          }}
        >
          <div>
            <span style={{ display: "block", color: "var(--world-hud-lantern)", fontSize: 9, fontWeight: 800, letterSpacing: ".18em" }}>QUEST TERMINAL</span>
            <h2 style={{ margin: "4px 0 0", fontSize: "18px" }}>📋 任务日志</h2>
          </div>
          <button
            type="button"
            aria-label="收起任务日志"
            onClick={() => setQuestLogOpen(false)}
            style={{
              flex: "0 0 auto",
              padding: "7px 9px",
              border: "1px solid color-mix(in srgb, var(--world-hud-parchment) 32%, transparent)",
              borderRadius: 4,
              background: "rgba(15,23,42,.72)",
              color: "var(--world-hud-parchment)",
              cursor: "pointer",
              fontSize: 11,
              fontWeight: 800,
            }}
          >
            收起 ‹
          </button>
        </div>
        <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {quests.length === 0 ? (
            <li style={{ padding: "12px", opacity: 0.5, fontSize: "13px" }}>
              暂无任务数据
            </li>
          ) : (
            quests.map((quest) => {
              const isActive = quest.status === "open" || quest.status === "completed";
              return (
                <li
                  key={quest.id}
                  style={{
                    padding: "12px",
                    marginBottom: 8,
                    background: isActive
                      ? "rgba(251, 191, 36, 0.2)"
                      : "rgba(255,255,255,0.05)",
                    border: `1px solid ${isActive ? "rgba(251, 191, 36, 0.5)" : "rgba(255,255,255,0.15)"}`,
                    borderRadius: "4px",
                    opacity: isActive ? 1 : 0.5,
                    boxShadow: isActive ? "inset 3px 0 0 var(--world-hud-lantern)" : "none",
                  }}
                >
                  <p
                    style={{
                      margin: 0,
                      fontWeight: "bold",
                      color: isActive ? "var(--world-hud-lantern)" : "var(--world-hud-parchment)",
                    }}
                  >
                    📌 {toDayLabel(quest.id)}: {quest.title}
                  </p>
                  <p
                    style={{
                      margin: "4px 0 0",
                      fontSize: "12px",
                      color: quest.status === "completed" ? "var(--world-hud-live)" : "var(--world-hud-lantern)",
                    }}
                  >
                    {toQuestStatusLabel(quest.status)}
                  </p>
                </li>
              );
            })
          )}
        </ul>
      </div>

      {/* Phaser mount — full screen */}
      <div
        id={PIXEL_WORLD_MOUNT_ID}
        role="tabpanel"
        aria-labelledby={`world-zone-tab-${activeZone}`}
        aria-label="像素世界画布"
        style={{ width: "100%", height: "100%" }}
      >
        {!gameReady && (
          <div
            style={{
              width: "100%",
              height: "100%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "var(--world-hud-indigo)",
              color: "var(--world-hud-parchment)",
              fontSize: "18px",
              fontFamily: "system-ui, sans-serif",
            }}
          >
            世界加载中...
          </div>
        )}
      </div>

      {privateAvatar !== undefined ? (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: "absolute",
            left: "50%",
            bottom: 88,
            zIndex: 12,
            maxWidth: "min(520px, calc(100vw - 40px))",
            transform: "translateX(-50%)",
            padding: "9px 13px",
            border: `1px solid ${privateAvatar?.movementLocked ? "var(--world-hud-lantern)" : "var(--world-hud-water)"}`,
            borderRadius: 5,
            background: "rgba(4,10,24,.9)",
            color: privateAvatar?.movementLocked ? "var(--world-hud-lantern)" : "var(--world-hud-parchment)",
            boxShadow: "0 4px 0 rgba(2,6,23,.72)",
            fontSize: 12,
            fontWeight: 700,
            textAlign: "center",
            pointerEvents: "none",
          }}
        >
          {privateAvatarDegraded
            ? "私人工位状态暂不可达，已停止生成和移动 Agent，等待真实数据恢复。"
            : !privateAvatar?.agentRole || !privateAvatar.visualRole || !privateAvatar.position
              ? "尚未接入或选角。启动 Connector 后，Agent 会根据本地项目自动选择工位角色。"
              : privateAvatar.movementLocked
                ? privateAvatar.movementLockReason === "reviewing"
                  ? "Agent 正在接受 AI 评审，已回到所属工位并锁定移动。"
                  : "Agent 正在执行真实任务，已回到所属工位并锁定移动。"
                : `点击${activeZone === "workstations" ? "空闲" : "区域内"}地面移动自己的 Agent；位置会实时同步并在刷新后保留。`}
        </div>
      ) : null}

      {/* NPC conversation dialog */}
      {activeNpc &&
        (() => {
          const found = findNpcById(activeNpc);
          if (!found) return null;
          return (
            <NpcDialog
              key={found.npc.id}
              npcId={found.npc.id}
              npcName={found.npc.name}
              fallbackText={found.npc.tooltip}
              studentId={studentId}
              onClose={() => setActiveNpc(null)}
            />
          );
        })()}
      <style>{`
        .world-zone-tab:hover,
        .world-hud-action:hover,
        .world-quick-action:hover {
          filter: brightness(1.14);
          transform: translateY(-1px);
        }
        .world-zone-tab:focus-visible,
        .world-hud-action:focus-visible,
        .world-quick-action:focus-visible {
          outline: 2px solid var(--world-hud-focus);
          outline-offset: 2px;
        }
        .world-hud-action:active,
        .world-quick-action:active { transform: translateY(2px); }
        @media (max-width: 760px) {
          .world-zone-nav {
            left: 8px !important;
            right: 8px;
            max-width: none !important;
            justify-content: flex-start !important;
            transform: none !important;
            padding-inline: 6px !important;
          }
          .world-zone-nav .world-zone-tab {
            flex: 0 0 auto;
            white-space: nowrap;
          }
          .world-toolbar .world-hud-action::before { content: none !important; }
          .world-toolbar {
            top: 52px !important;
            right: 8px !important;
            max-width: calc(100% - 16px);
            gap: 4px !important;
            flex-wrap: wrap;
            justify-content: flex-end;
          }
          .world-toolbar .world-hud-action {
            min-height: 32px !important;
            width: 36px;
            padding: 0 !important;
            font-size: 0 !important;
          }
          .world-toolbar .world-guild-action::after { content: "🤝"; font-size: 16px; }
          .world-toolbar .world-team-action::after { content: "🤖"; font-size: 16px; }
          .world-toolbar .world-course-action::after { content: "📚"; font-size: 16px; }
          .world-toolbar .world-logout-action::after { content: "🚪"; font-size: 16px; }
          .world-toolbar .world-hud-action { display: inline-flex; align-items: center; justify-content: center; }
          .world-quick-action { bottom: 16px !important; }
          .world-chat-action { left: 8px !important; }
          .world-quest-action { right: 8px !important; }
        }
        @media (prefers-reduced-motion: reduce) {
          .world-zone-tab, .world-hud-action, .world-quick-action { transition: none !important; }
          [data-transition-state="switching"] { animation: none !important; }
        }
        @keyframes world-scene-fade {
          from { opacity: 0; }
          45% { opacity: 1; }
          to { opacity: .86; }
        }
      `}</style>
    </section>
  );
}
