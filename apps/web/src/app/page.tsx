import { getMyGuildWorkspaceSafe, getQuestListSafe, getReviewQueueSafe, getWorldPayloadSafe } from "../lib/api-client";
import { getServerSession } from "../lib/server-session";
import { SessionBanner } from "../components/auth/session-banner";
import { WorldShell } from "../components/world/world-shell";
import { AgentConnectorPanel } from "../components/agent/agent-connector-panel";
import { AgentConnectorStatusProvider } from "../components/agent/agent-connector-status";
import { StudentClassroomBanner } from "../components/classroom/student-classroom-banner";
import { WebsiteLotteryPanel } from "../components/website-lottery/website-lottery-panel";
import { ShowcasePanel } from "../components/showcase/showcase-panel";
import { getActiveClassroomSafe } from "../lib/api-client";
import type { ZoneId } from "../components/world/zone-config";

export const dynamic = "force-dynamic";

const WORLD_ZONES = new Set<ZoneId>([
  "lobby",
  "workstations",
  "collab-room",
  "review-station",
  "agent-lab",
]);

export default async function HomePage({
  searchParams,
}: {
  searchParams?: Promise<{ zone?: string }>;
}) {
  const resolvedSearchParams: { zone?: string } = searchParams
    ? await searchParams
    : {};
  const requestedZone = resolvedSearchParams.zone as ZoneId | undefined;
  const result = await getServerSession();
  const token = result.status === "authenticated" ? result.session.token : undefined;
  const [{ data, degraded }, questsResult, reviewResult, guildWorkspaceResult] = await Promise.all([
    getWorldPayloadSafe(token),
    getQuestListSafe(token),
    result.status === "authenticated" && result.session.user.role === "teacher"
      ? getReviewQueueSafe(result.session.token, 1, 50)
      : Promise.resolve(null),
    result.status === "authenticated" && result.session.user.role === "student"
      ? getMyGuildWorkspaceSafe(result.session.token)
      : Promise.resolve({ data: null, degraded: false }),
  ]);
  const guildWorkspace = guildWorkspaceResult.data;
  const initialZone = requestedZone && WORLD_ZONES.has(requestedZone)
    ? requestedZone
    : "lobby";
  const quests = questsResult.data;
  const onlineHomesteadCount = data.homesteads.filter((homestead) => homestead.isOnline).length;
  const completedQuestCount = quests.filter((quest) => quest.status === "completed").length;
  const activeQuest = quests.find((quest) => quest.status === "open");
  const viewerLevel = result.status === "authenticated"
    ? Math.max(result.session.user.level ?? 1, 1)
    : 1;
  const classroomResult = result.status === "authenticated" && result.session.user.role === "student"
    ? await getActiveClassroomSafe(result.session.token)
    : null;

  return (
    <main style={{ overflow: "hidden", background: "#070d1c" }}>
      <SessionBanner />
      <div style={{ position: "relative", flex: 1, minHeight: 0, overflow: "hidden" }}>
        <WorldShell
          initialZone={initialZone}
          currentDay={Math.max(data.currentDay, 1)}
          initialInstanceLabel={data.instance?.label}
          initialDataDegraded={degraded || questsResult.degraded}
          initialReviewMetrics={reviewResult?.data.summary ?? null}
        />
        <header className="guild-topbar">
          <div className="guild-mark" aria-hidden="true">AG</div>
          <div>
            <p className="guild-kicker">AGENT GUILD / WORLD OS</p>
            <p className="guild-title">星港学习世界</p>
          </div>
          <span className="guild-live-pill"><span aria-hidden="true" /> LIVE · 学期 01</span>
        </header>
        <details className="mission-rail" aria-label="今日任务概览" open>
          <summary
            aria-controls="mission-rail-body"
            aria-label={`收起或展开第 ${Math.max(data.currentDay, 1)} 天行动`}
            className="mission-rail__head"
            role="button"
          >
            <div>
              <p className="mission-rail__eyebrow">TODAY'S RUN</p>
              <h2>第 {Math.max(data.currentDay, 1)} 天行动</h2>
            </div>
            <div className="mission-rail__head-actions">
              <span className="mission-rail__level">LV.{viewerLevel}</span>
              <span className="mission-rail__toggle" aria-hidden="true">
                <span className="mission-rail__toggle-expanded">收起</span>
                <span className="mission-rail__toggle-collapsed">展开</span>
                <span className="mission-rail__toggle-icon">⌃</span>
              </span>
            </div>
          </summary>
          <div className="mission-rail__body" id="mission-rail-body">
            <div className="mission-rail__stats">
              <div><b>{onlineHomesteadCount}</b><span>在线成员</span></div>
              <div><b>{completedQuestCount}</b><span>已完成</span></div>
              <div><b>{quests.length}</b><span>总任务</span></div>
            </div>
            {activeQuest ? (
              <div className="mission-card mission-card--active">
                <span className="mission-card__status">● 当前任务</span>
                <strong>{activeQuest.title}</strong>
                <p>{activeQuest.description ?? "完成今日挑战，解锁下一块世界区域。"}</p>
              </div>
            ) : (
              <div className="mission-card mission-card--empty">
                <span className="mission-card__status">○ 等待同步</span>
                <strong>任务日志暂未加载</strong>
                <p>进入课程或稍后刷新，继续你的 Agent 训练。</p>
              </div>
            )}
            <div className="mission-rail__links">
              <a href="/chat/public">打开公共交流 <span>↗</span></a>
              <a href="/guilds">查看工会排行 <span>↗</span></a>
            </div>
          </div>
        </details>
        <section
          aria-label="主城区概览"
          className="student-world-brand"
          style={{
            position: "absolute",
            top: "50px",
            right: "16px",
            zIndex: 20,
            display: "flex",
            alignItems: "center",
            gap: "12px",
            maxWidth: "calc(100vw - 32px)",
            padding: "7px 11px",
            color: "#fff",
            background: "linear-gradient(180deg, rgba(10,18,38,.92), rgba(5,10,24,.88))",
            border: "1px solid rgba(125,211,252,.42)",
            borderRadius: "5px",
            boxShadow: "0 4px 0 rgba(2,6,23,.72), inset 0 1px 0 rgba(255,255,255,.08)",
            backdropFilter: "blur(8px)",
          }}
        >
          <span
            aria-hidden="true"
            style={{
              width: 8,
              height: 8,
              background: degraded ? "#fbbf24" : "#4ade80",
              boxShadow: `0 0 10px ${degraded ? "#fbbf24" : "#4ade80"}`,
              flex: "0 0 auto",
            }}
          />
          <div>
            <span style={{ display: "block", color: "#7dd3fc", fontSize: 9, fontWeight: 800, letterSpacing: "0.18em" }}>
              AGENT GUILD / LIVE WORLD
            </span>
            <h1
              style={{
                color: "#fff",
                textShadow: "2px 2px 0 rgba(0,0,0,.55)",
                fontSize: "18px",
                lineHeight: 1.25,
                margin: 0,
                letterSpacing: "0.02em",
              }}
            >
              主城区{data.instance?.label ? ` · 大厅 ${data.instance.label}` : ""}
              {data.currentDay > 0 ? ` · 第 ${data.currentDay} 天` : ""}
            </h1>
          </div>
          <span
            className="student-world-online"
            style={{
              marginLeft: 4,
              paddingLeft: 12,
              borderLeft: "1px solid rgba(148,163,184,.25)",
              color: "#cbd5e1",
              fontSize: 11,
              whiteSpace: "nowrap",
            }}
          >
            在线家园 <b style={{ color: "#86efac" }}>{onlineHomesteadCount}</b> / {data.homesteads.length}
          </span>
        </section>
        {degraded || result.status === "api-unreachable" ? (
          <p
            role="status"
            style={{
              position: "absolute",
              bottom: "78px",
              left: "16px",
              zIndex: 20,
              maxWidth: "min(440px, calc(100vw - 32px))",
              margin: 0,
              padding: "9px 12px",
              color: "#fecaca",
              background: "rgba(69,10,10,.88)",
              border: "1px solid rgba(248,113,113,.5)",
              borderRadius: 5,
              boxShadow: "0 4px 0 rgba(20,4,4,.65)",
              fontSize: 12,
            }}
          >
            实时教学 API 暂不可达，主城区已降级为空态展示。
          </p>
        ) : null}
        {result.status === "authenticated" && result.session.user.role === "student" && classroomResult && !classroomResult.degraded ? (
          <div
            className="student-classroom-dock"
            style={{ position: "absolute", left: 0, right: 0, bottom: 72, zIndex: 19, pointerEvents: "none" }}
          >
            <div style={{ pointerEvents: "auto" }}>
              <StudentClassroomBanner
                snapshot={classroomResult.data}
                token={result.session.token}
                studentId={result.session.user.id}
              />
            </div>
          </div>
        ) : null}
        {result.status === "authenticated" && result.session.user.role === "student" ? (
          <AgentConnectorStatusProvider>
            <AgentConnectorPanel dayId={`day-${Math.max(data.currentDay, 1)}`} />
            <WebsiteLotteryPanel dayId={`day-${Math.max(data.currentDay, 1)}`} />
            <ShowcasePanel dayId={`day-${Math.max(data.currentDay, 1)}`} />
          </AgentConnectorStatusProvider>
        ) : result.status === "authenticated" ? (
          <>
            <WebsiteLotteryPanel dayId={`day-${Math.max(data.currentDay, 1)}`} />
            <ShowcasePanel dayId={`day-${Math.max(data.currentDay, 1)}`} />
          </>
        ) : null}
      </div>
      <style>{`
        @media (max-width: 720px) {
          .student-world-brand { top: 52px !important; right: 8px !important; }
          .student-world-online { display: none !important; }
          .student-classroom-dock { bottom: 68px !important; }
        }
      `}</style>
    </main>
  );
}
