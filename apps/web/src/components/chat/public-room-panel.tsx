"use client";

import { useState, type CSSProperties } from "react";
import {
  getPublicRoomDetail,
  getPublicRoomsSafe,
  joinPublicRoom,
  leavePublicRoom,
  type PublicRoomDetail,
  type PublicRoomSummary,
} from "../../lib/api-client";
import { loadSession } from "../../lib/session";

const panelStyle: CSSProperties = {
  display: "grid",
  gap: 16,
};

const cardStyle: CSSProperties = {
  padding: "18px",
  borderRadius: 8,
  border: "1px solid rgba(125,211,252,.28)",
  background: "linear-gradient(145deg, rgba(17,34,61,.92), rgba(8,17,35,.94))",
  boxShadow: "0 6px 0 rgba(2,6,23,.46)",
};

const actionStyle: CSSProperties = {
  minHeight: 38,
  padding: "8px 12px",
  borderRadius: 4,
  border: "1px solid rgba(186,230,253,.58)",
  background: "linear-gradient(180deg, #0e7490, #075985)",
  color: "#fff",
  cursor: "pointer",
  fontWeight: 800,
};

function displayRoomName(roomId: string) {
  const match = roomId.match(/-(\d+)$/);
  return match ? `协作室-${match[1].padStart(3, "0")}` : roomId;
}

function nextRoomLabel(roomId: string | null) {
  return roomId ? displayRoomName(roomId) : null;
}

type PublicRoomPanelProps = {
  initialRooms: PublicRoomSummary[];
  initialDetail?: PublicRoomDetail | null;
  sessionToken?: string;
};

export function PublicRoomPanel({
  initialRooms,
  initialDetail = null,
  sessionToken,
}: PublicRoomPanelProps) {
  const [rooms, setRooms] = useState(initialRooms);
  const [detail, setDetail] = useState(initialDetail);
  const [query, setQuery] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [busyRoomId, setBusyRoomId] = useState<string | null>(null);

  const session = loadSession();
  const token = sessionToken ?? session?.token;

  async function search() {
    if (!token) {
      setFeedback("请先登录后搜索公共协作室。");
      return;
    }
    setIsLoading(true);
    setFeedback(null);
    const result = await getPublicRoomsSafe("collab-room", query || undefined, token);
    setRooms(result.data);
    if (result.degraded) {
      setFeedback("公共协作室暂不可用，当前未展示虚构人数。");
    }
    setIsLoading(false);
  }

  async function join(roomId: string) {
    if (!token) {
      setFeedback("请先登录后加入公共协作室。");
      return;
    }
    setBusyRoomId(roomId);
    setFeedback(null);
    try {
      const result = await joinPublicRoom(roomId, token);
      setRooms((current) => current.map((room) => room.roomId === roomId ? result.room : room));
      const nextDetail = await getPublicRoomDetail(roomId, token);
      setDetail(nextDetail);
    } catch (error) {
      const fullError = error as { code?: string; nextAvailableRoomId?: string | null };
      if (fullError.code === "ROOM_FULL") {
        const next = nextRoomLabel(fullError.nextAvailableRoomId ?? null);
        setFeedback(next ? `${displayRoomName(roomId)} 已满，请加入${next}。` : `${displayRoomName(roomId)} 已满，请选择其他协作室。`);
      } else {
        setFeedback("加入失败，请稍后重试。");
      }
    } finally {
      setBusyRoomId(null);
    }
  }

  async function leave(roomId: string) {
    if (!token) return;
    setBusyRoomId(roomId);
    setFeedback(null);
    try {
      const room = await leavePublicRoom(roomId, token);
      setRooms((current) => current.map((item) => item.roomId === roomId ? room : item));
      setDetail(null);
      setFeedback(`已离开${room.displayName}。`);
    } catch {
      setFeedback("离开失败，请稍后重试。");
    } finally {
      setBusyRoomId(null);
    }
  }

  return (
    <section style={panelStyle} aria-label="公共协作室">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void search();
        }}
        style={{ ...cardStyle, display: "flex", flexWrap: "wrap", gap: 10, alignItems: "end" }}
      >
        <label style={{ display: "grid", gap: 6, flex: "1 1 220px", color: "#cbd5e1", fontSize: 13 }}>
          按编号搜索协作室
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="例如 001"
            style={{ minHeight: 38, borderRadius: 4, border: "1px solid rgba(148,163,184,.28)", background: "rgba(2,6,23,.45)", color: "#fff", padding: "8px 10px" }}
          />
        </label>
        <button type="submit" disabled={isLoading} style={{ ...actionStyle, opacity: isLoading ? .65 : 1 }}>
          搜索
        </button>
      </form>

      {feedback ? <p role="status" style={{ margin: 0, color: "#fde68a", fontSize: 13 }}>{feedback}</p> : null}

      <div style={{ display: "grid", gap: 12 }}>
        {rooms.length === 0 ? (
          <p style={{ ...cardStyle, margin: 0, color: "#94a3b8" }}>当前没有可展示的公共协作室。</p>
        ) : rooms.map((room) => {
          const next = nextRoomLabel(room.nextAvailableRoomId);
          const isBusy = busyRoomId === room.roomId;
          return (
            <article key={room.roomId} style={cardStyle}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "start" }}>
                <div>
                  <h2 style={{ margin: 0, color: "#fff", fontSize: 18 }}>{room.displayName}</h2>
                  <p style={{ margin: "6px 0 0", color: room.isFull ? "#fca5a5" : "#a7f3d0", fontWeight: 800 }}>{room.memberCount}/{room.capacity}</p>
                </div>
                {room.isMember ? (
                  <button type="button" onClick={() => void leave(room.roomId)} disabled={isBusy} style={actionStyle}>离开{room.displayName}</button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void join(room.roomId)}
                    disabled={room.isFull || isBusy}
                    aria-label={room.isFull ? `${room.displayName} 已满` : `加入${room.displayName}`}
                    style={{ ...actionStyle, opacity: room.isFull || isBusy ? .55 : 1, cursor: room.isFull ? "not-allowed" : "pointer" }}
                  >
                    {room.isFull ? "已满" : "加入"}
                  </button>
                )}
              </div>
              {room.isMember ? <p style={{ margin: "12px 0 0", color: "#a7f3d0", fontSize: 13 }}>已在{room.displayName}</p> : null}
              {room.isFull && next ? <p style={{ margin: "12px 0 0", color: "#fde68a", fontSize: 13 }}>可加入{next}</p> : null}
            </article>
          );
        })}
      </div>

      {detail?.room.isMember ? (
        <section style={cardStyle} aria-label="当前公共协作室">
          <h2 style={{ margin: 0, color: "#fff", fontSize: 17 }}>已进入 {detail.room.displayName}</h2>
          <p style={{ color: "#94a3b8", fontSize: 13 }}>当前在线成员由服务端房间记录维护。</p>
        </section>
      ) : null}
    </section>
  );
}
