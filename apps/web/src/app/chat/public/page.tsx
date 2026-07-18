import type { CSSProperties } from "react";
import Link from "next/link";
import { SessionBanner } from "../../../components/auth/session-banner";
import { PublicRoomPanel } from "../../../components/chat/public-room-panel";
import { getPublicRoomDetail, getPublicRoomsSafe } from "../../../lib/api-client";
import { getServerSession } from "../../../lib/server-session";

export const dynamic = "force-dynamic";

const pageStyle: CSSProperties = {
  minHeight: "100vh",
  background: "linear-gradient(145deg, #07101f 0%, #10172e 52%, #071525 100%)",
  color: "#e2e8f0",
  fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif',
};

const cardStyle: CSSProperties = {
  border: "1px solid rgba(125,211,252,.26)",
  borderRadius: 8,
  padding: "clamp(20px, 4vw, 32px)",
  background: "linear-gradient(145deg, rgba(16,34,62,.94), rgba(12,18,42,.94))",
  boxShadow: "0 7px 0 rgba(2,6,23,.52)",
};

type PublicChatPageProps = {
  searchParams?: Promise<{ query?: string | string[] }>;
};

export default async function PublicChatPage({ searchParams }: PublicChatPageProps) {
  const sessionResult = await getServerSession();

  if (sessionResult.status !== "authenticated") {
    const offline = sessionResult.status === "api-unreachable";
    return (
      <main style={pageStyle} data-scrollable="true">
        <div style={{ width: "min(960px, calc(100% - 32px))", margin: "0 auto", padding: "30px 0 72px" }}>
          <SessionBanner />
          <section style={{ ...cardStyle, marginTop: 24 }}>
            <h1 style={{ margin: 0, color: "#fff", fontSize: "clamp(26px, 5vw, 38px)" }}>公共交流区</h1>
            <p style={{ color: offline ? "#fde68a" : "#94a3b8", lineHeight: 1.7 }}>
              {offline ? "教学 API 暂不可达，请稍后刷新重试。" : "请先登录后搜索或加入公共协作室。"}
            </p>
            {!offline ? <Link href="/login" style={{ color: "#bae6fd" }}>前往登录 →</Link> : null}
          </section>
        </div>
      </main>
    );
  }

  const resolvedSearch = await searchParams;
  const queryValue = resolvedSearch?.query;
  const query = typeof queryValue === "string" ? queryValue : undefined;
  const roomsResult = await getPublicRoomsSafe("collab-room", query, sessionResult.session.token);
  const joinedRoom = roomsResult.data.find((room) => room.isMember);
  const detail = joinedRoom
    ? await getPublicRoomDetail(joinedRoom.roomId, sessionResult.session.token).catch(() => null)
    : null;

  return (
    <main style={pageStyle} data-scrollable="true">
      <div style={{ width: "min(960px, calc(100% - 32px))", margin: "0 auto", padding: "30px 0 72px" }}>
        <SessionBanner />
        <nav aria-label="公共交流路径" style={{ marginTop: 24, display: "flex", gap: 16 }}>
          <Link href="/" style={{ color: "#bae6fd" }}>← 返回主城区</Link>
          <Link href="/guilds" style={{ color: "#bae6fd" }}>工会专属空间 →</Link>
        </nav>
        <header style={{ ...cardStyle, marginTop: 18, marginBottom: 18 }}>
          <span style={{ color: "#7dd3fc", fontSize: 10, fontWeight: 800, letterSpacing: ".16em" }}>PUBLIC COLLABORATION</span>
          <h1 style={{ margin: "8px 0", color: "#fff", fontSize: "clamp(26px, 5vw, 38px)" }}>公共交流区</h1>
          <p style={{ margin: 0, color: "#94a3b8", lineHeight: 1.7 }}>不需要加入工会。每间协作室最多 10 人，满员后由系统创建下一个公共协作室。</p>
        </header>
        {roomsResult.degraded ? (
          <p role="status" style={{ margin: "0 0 16px", ...cardStyle, color: "#fde68a" }}>公共协作室数据暂不可达，当前显示安全空态。</p>
        ) : null}
        <PublicRoomPanel
          initialRooms={roomsResult.data}
          initialDetail={detail}
          sessionToken={sessionResult.session.token}
        />
      </div>
    </main>
  );
}
