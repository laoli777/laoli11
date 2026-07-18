import Link from "next/link";
import { SessionBanner } from "../../components/auth/session-banner";
import { AgentConnectorPanel } from "../../components/agent/agent-connector-panel";
import { ClassroomControlPanel } from "../../components/classroom/classroom-control-panel";
import { HelpQueue } from "../../components/classroom/help-queue";
import { DayPanel } from "../../components/quests/day-panel";
import { AgentAssignmentBoard } from "../../components/teacher/agent-assignment-board";
import { ClassInsightPanel } from "../../components/teacher/class-insight-panel";
import { ReviewQueue } from "../../components/teacher/review-queue";
import { TeacherDashboardPanel } from "../../components/teacher/teacher-dashboard";
import { TeacherTaskBoard } from "../../components/teacher/teacher-task-board";
import { WebsiteLotteryManager } from "../../components/website-lottery/website-lottery-manager";
import {
  getActiveClassroomSafe,
  getAgentAssignmentsSafe,
  getHelpRequestsSafe,
  getQuestListSafe,
  getReviewQueueSafe,
  getTeacherDashboardSafe,
  getTeacherTaskProgressSafe,
  type ReviewQueueItem,
  type TeacherDashboard,
} from "../../lib/api-client";
import { toDayLabel, toDayStatus, toRewardText, toTimeLabel } from "../../lib/format";
import { getServerSession } from "../../lib/server-session";
import type { HelpRequest } from "contracts";
import styles from "./page.module.css";

export const dynamic = "force-dynamic";

const progressLabels: Record<TeacherDashboard["students"][number]["progressStatus"], string> = {
  not_started: "未开始",
  submitted: "已提交",
  reviewed: "已评审",
};

const connectorLabels: Record<TeacherDashboard["students"][number]["connectorStatus"], string> = {
  not_connected: "未接入",
  offline: "离线",
  online: "在线",
};

const taskLabels: Record<NonNullable<TeacherDashboard["students"][number]["agentTaskStatus"]>, string> = {
  blocked: "已阻塞",
  queued: "排队中",
  leased: "已领取",
  running: "执行中",
  completed: "已完成",
  failed: "执行失败",
  needs_teacher: "需老师处理",
  cancelled: "已取消",
};

const attentionReasonLabels: Record<TeacherDashboard["attention"][number]["reasons"][number], string> = {
  help_blocked: "环境或流程阻塞",
  help_requested: "已发起课堂求助",
  review_needs_teacher: "评审需要老师接管",
  agent_failed: "Agent 执行失败",
  agent_needs_teacher: "Agent 等待老师处理",
  overdue_not_submitted: "逾期未提交",
};

function toDecisionLabel(decision: Exclude<ReviewQueueItem["decision"], null>) {
  if (decision === "approve") return "已通过";
  if (decision === "adjust") return "需要调整";
  return "已退回";
}

function toReviewStatusLabel(item: ReviewQueueItem) {
  if (item.reviewStatus === "queued") return "AI评审中";
  if (item.reviewStatus === "ai_reviewed") return "待老师裁定";
  if (item.reviewStatus === "needs_teacher") return "AI失败 · 请老师接管";
  return toDecisionLabel(item.decision ?? "approve");
}

function toNextDayId(dayIds: string[]) {
  const maxDay = dayIds.reduce((currentMax, dayId) => {
    const match = /^day-(\d+)$/i.exec(dayId);
    return match ? Math.max(currentMax, Number(match[1])) : currentMax;
  }, 0);
  return `day-${maxDay + 1}`;
}

type TeacherPageProps = {
  searchParams?: Promise<{ reviewPage?: string | string[] }>;
};

export default async function TeacherPage({ searchParams }: TeacherPageProps) {
  const result = await getServerSession();

  if (result.status === "unauthenticated") {
    return <AccessState message="请先登录老师账号。" loginLink />;
  }

  if (result.status === "api-unreachable") {
    return <AccessState message="教学 API 暂不可达，请稍后刷新重试。" warning />;
  }

  const session = result.session;
  const classroomResult = await getActiveClassroomSafe(session.token);
  const classroom = classroomResult.data;
  const canEnterAsAssistant = !classroomResult.degraded && classroom.viewer.role === "assistant";

  if (session.user.role !== "teacher" && !canEnterAsAssistant) {
    return <AccessState message="当前账号无权进入老师工作台。" />;
  }

  if (session.user.role !== "teacher") {
    const helpResult = classroom.session.id
      ? await getHelpRequestsSafe(classroom.session.id, session.token)
      : { data: [] as HelpRequest[], degraded: classroomResult.degraded };

    return (
      <main data-scrollable="true" className={styles.page}>
        <SessionBanner />
        <div className={styles.assistantContainer}>
          <CompactHero
            roleLabel="课堂助教"
            statusLabel={classroom.session.status === "live" ? "课堂进行中" : "等待课堂开始"}
          />
          {classroomResult.degraded || helpResult.degraded ? (
            <DegradedNotice>课堂求助数据暂不可达，当前保留安全空态。</DegradedNotice>
          ) : null}
          <section id="classroom" className={styles.contentSection}>
            <SectionHeading eyebrow="ASSISTANT DESK" title="课堂求助" description="助教账号仅处理当前课堂已授权的求助，不开放老师统计、任务和评审能力。" />
            <div className={styles.flushChild}>
              <HelpQueue
                sessionId={classroom.session.id}
                requests={helpResult.data}
                token={session.token}
                canHandleHelp={classroom.viewer.canHandleHelp}
              />
            </div>
          </section>
        </div>
      </main>
    );
  }

  const resolvedSearchParams = await searchParams;
  const reviewPageValue = resolvedSearchParams?.reviewPage;
  const reviewPage = Math.max(1, Number.parseInt(typeof reviewPageValue === "string" ? reviewPageValue : "1", 10) || 1);
  const questsResult = await getQuestListSafe(session.token);
  const quests = questsResult.data;
  const currentQuest = quests.find((quest) => quest.status === "open") ?? quests[0];
  const currentDayId = currentQuest?.dayId ?? currentQuest?.id ?? classroom.session.dayId ?? "day-1";

  const [reviewResult, helpResult, taskProgressResult, assignmentResult, dashboardResult] = await Promise.all([
    getReviewQueueSafe(session.token, reviewPage, 50),
    classroomResult.degraded || !classroom.session.id
      ? Promise.resolve({ data: [] as HelpRequest[], degraded: classroomResult.degraded })
      : getHelpRequestsSafe(classroom.session.id, session.token),
    getTeacherTaskProgressSafe(session.token),
    getAgentAssignmentsSafe(session.token),
    getTeacherDashboardSafe(currentDayId, session.token),
  ]);

  const dashboard = dashboardResult.data;
  const courseWorldId = taskProgressResult.data[0]?.courseWorldId
    ?? currentQuest?.courseWorldId
    ?? classroom.session.courseWorldId
    ?? dashboard.scope.courseWorldId
    ?? "";
  const defaultDayId = toNextDayId([
    ...taskProgressResult.data.map((task) => task.dayId),
    ...quests.map((quest) => quest.dayId ?? quest.id),
  ]);
  const assignmentStudents = Array.from(new Map([
    ...dashboard.students.map((student) => [student.studentId, { id: student.studentId, displayName: student.displayName }] as const),
    ...taskProgressResult.data.flatMap((task) => task.students).map((student) => [student.studentId, { id: student.studentId, displayName: student.displayName }] as const),
  ]).values());
  const dayItems = quests.map((quest) => ({
    id: quest.id,
    label: toDayLabel(quest.id),
    title: quest.title,
    status: toDayStatus(quest.status),
    reward: toRewardText(quest.status),
  }));
  const degraded = questsResult.degraded
    || reviewResult.degraded
    || classroomResult.degraded
    || helpResult.degraded
    || taskProgressResult.degraded
    || assignmentResult.degraded
    || dashboardResult.degraded;

  return (
    <main data-scrollable="true" className={styles.page}>
      <SessionBanner />
      <div className={styles.layout}>
        <aside className={styles.sidebar} aria-label="老师工作台分区导航">
          <div className={styles.brandBlock}>
            <span>TEACHER OS</span>
            <strong>教学指挥中心</strong>
          </div>
          <nav className={styles.navigation} aria-label="老师工作台分区导航">
            <a href="#overview"><span aria-hidden="true">01</span>教学总览</a>
            <a href="#classroom"><span aria-hidden="true">02</span>课堂运行<em>{dashboard.summary.openHelpRequests}</em></a>
            <a href="#tasks"><span aria-hidden="true">03</span>任务与 Agent</a>
            <a href="#reviews"><span aria-hidden="true">04</span>评审中心<em>{dashboard.summary.pendingReviews}</em></a>
            <a href="#students"><span aria-hidden="true">05</span>学生与协作<em>{dashboard.summary.totalStudents}</em></a>
          </nav>
          <div className={styles.sidebarFooter}>
            <span className={classroom.session.status === "live" ? styles.liveDot : styles.idleDot} aria-hidden="true" />
            <span>{classroom.session.status === "live" ? "课堂运行中" : "课堂待开始"}</span>
          </div>
        </aside>

        <div className={styles.content}>
          <CompactHero
            roleLabel="老师"
            statusLabel={classroom.session.status === "live" ? "课堂进行中" : "等待课堂开始"}
          />

          {degraded ? (
            <DegradedNotice>部分实时接口暂不可达；已保留最后一次成功数据或安全空态，请稍后使用“刷新全部”重试。</DegradedNotice>
          ) : null}

          <TeacherDashboardPanel
            initialDashboard={dashboard}
            dayId={currentDayId}
            token={session.token}
            initiallyDegraded={dashboardResult.degraded}
          />

          <section id="classroom" className={styles.contentSection}>
            <SectionHeading
              eyebrow="LIVE CLASSROOM"
              title="课堂运行"
              description="左侧推进课堂阶段，右侧处理学生求助；关键异常会同步进入总览关注清单。"
            />
            <div className={styles.twoColumnGrid}>
              <div className={styles.flushChild}>
                {classroom.viewer.canControlStages ? <ClassroomControlPanel snapshot={classroom} token={session.token} /> : <EmptyState text="当前没有可控制的课堂阶段。" />}
              </div>
              <div className={styles.flushChild}>
                {classroom.viewer.canHandleHelp ? (
                  <HelpQueue sessionId={classroom.session.id} requests={helpResult.data} token={session.token} canHandleHelp />
                ) : <EmptyState text="当前课堂未开放求助处理。" />}
              </div>
            </div>
          </section>

          <section id="tasks" className={styles.contentSection}>
            <SectionHeading
              eyebrow="TASK & AGENT OPS"
              title="任务与 Agent"
              description="先确认 Day，再发布任务、派发 Agent，最后管理老师 Connector 与网站任务。"
            />
            <div className={`${styles.flushChild} ${styles.dayPanel}`}>
              <DayPanel currentDayId={currentQuest?.id ?? ""} days={dayItems} />
            </div>
            <div className={styles.taskStack}>
              <div className={styles.flushChild}>
                <TeacherTaskBoard initialTasks={taskProgressResult.data} courseWorldId={courseWorldId} defaultDayId={defaultDayId} token={session.token} />
              </div>
              <div className={styles.flushChild}>
                <AgentAssignmentBoard
                  initialRuns={assignmentResult.data}
                  students={assignmentStudents}
                  courseWorldId={courseWorldId}
                  defaultDayId={currentDayId}
                  token={session.token}
                />
              </div>
              <div className={styles.taskUtilityGrid}>
                <div className={styles.flushChild}>
                  <AgentConnectorPanel dayId={currentDayId} variant="embedded" title="老师 Agent" />
                </div>
                <div className={styles.flushChild}>
                  <WebsiteLotteryManager dayId={currentDayId} days={dayItems} />
                </div>
              </div>
            </div>
          </section>

          <section id="reviews" className={styles.contentSection}>
            <SectionHeading
              eyebrow="REVIEW CENTER"
              title="评审中心"
              description="先看整体共性，再处理具体提交；顶部汇总已集中到教学总览，不在列表重复展示。"
            />
            <div className={styles.flushChild}><ClassInsightPanel /></div>
            <div className={styles.flushChild}>
              <ReviewQueue
                showSummary={false}
                summary={reviewResult.data.summary}
                pagination={reviewResult.data.pagination}
                items={reviewResult.data.items.map((item) => ({
                  submissionId: item.submissionId,
                  studentName: item.studentName,
                  guildName: item.guildName,
                  dayLabel: item.dayLabel,
                  decisionLabel: toReviewStatusLabel(item),
                  reviewStatus: item.reviewStatus,
                  isPendingTeacherDecision: item.isPendingTeacherDecision,
                  finalScore: item.finalScore,
                  suggestedScore: item.suggestedScore,
                  decision: item.decision,
                  submittedAtLabel: toTimeLabel(item.submittedAt),
                  rationale: item.rationale,
                }))}
              />
            </div>
          </section>

          <section id="students" className={styles.contentSection}>
            <SectionHeading
              eyebrow="STUDENT OPERATIONS"
              title="学生与协作"
              description="全班作业、Connector、Agent 和关注状态同屏展示；数据范围排除 NPC 虚拟角色。"
              badge={`${dashboard.students.length} 人`}
            />
            <StudentRoster students={dashboard.students} />
          </section>
        </div>
      </div>
    </main>
  );
}

function AccessState({ message, warning = false, loginLink = false }: { message: string; warning?: boolean; loginLink?: boolean }) {
  return (
    <main data-scrollable="true" className={styles.page}>
      <SessionBanner />
      <div className={styles.accessState}>
        <span className={styles.heroEyebrow}>TEACHING COMMAND CENTER</span>
        <h1>老师工作台</h1>
        <p className={warning ? styles.warningText : undefined}>{message}</p>
        {loginLink ? <Link href="/login">前往登录 →</Link> : null}
      </div>
    </main>
  );
}

function CompactHero({ roleLabel, statusLabel }: { roleLabel: string; statusLabel: string }) {
  return (
    <header className={styles.hero}>
      <div>
        <span className={styles.heroEyebrow}>TEACHING COMMAND CENTER</span>
        <h1>老师工作台</h1>
        <p>{roleLabel}视角 · {statusLabel} · 教学数据、课堂处置与 Agent 运行统一协同。</p>
      </div>
      <Link href="/" className={styles.cityLink}><span aria-hidden="true">←</span>进入我的主城区</Link>
    </header>
  );
}

function SectionHeading({ eyebrow, title, description, badge }: { eyebrow: string; title: string; description: string; badge?: string }) {
  return (
    <div className={styles.sectionHeading}>
      <div>
        <span>{eyebrow}</span>
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
      {badge ? <strong>{badge}</strong> : null}
    </div>
  );
}

function DegradedNotice({ children }: { children: React.ReactNode }) {
  return <div role="status" className={styles.degradedNotice}><span aria-hidden="true">!</span>{children}</div>;
}

function EmptyState({ text }: { text: string }) {
  return <p className={styles.emptyState}>{text}</p>;
}

function StudentRoster({ students }: { students: TeacherDashboard["students"] }) {
  if (students.length === 0) return <EmptyState text="当前活跃教学班暂无真实学生。" />;

  return (
    <div className={styles.studentTableWrap}>
      <table className={styles.studentTable}>
        <thead>
          <tr>
            <th>学生</th>
            <th>作业状态</th>
            <th>Connector</th>
            <th>Agent 任务</th>
            <th>关注原因</th>
            <th><span className={styles.srOnly}>操作</span></th>
          </tr>
        </thead>
        <tbody>
          {students.map((student) => (
            <tr key={student.studentId}>
              <td data-label="学生">
                <span className={styles.studentIdentity}>
                  <span className={styles.studentAvatar} aria-hidden="true">{student.displayName.slice(0, 1).toUpperCase()}</span>
                  <span><strong>{student.displayName}</strong></span>
                </span>
              </td>
              <td data-label="作业状态"><StatusBadge tone={student.progressStatus}>{progressLabels[student.progressStatus]}</StatusBadge></td>
              <td data-label="Connector"><StatusBadge tone={student.connectorStatus}>{connectorLabels[student.connectorStatus]}</StatusBadge></td>
              <td data-label="Agent 任务">{student.agentTaskStatus ? <StatusBadge tone={student.agentTaskStatus}>{taskLabels[student.agentTaskStatus]}</StatusBadge> : <span className={styles.muted}>暂无任务</span>}</td>
              <td data-label="关注原因">
                {student.attentionReasons.length > 0 ? (
                  <span className={student.attentionSeverity === "critical" ? styles.criticalReason : styles.warningReason}>
                    {student.attentionReasons.map((reason) => attentionReasonLabels[reason]).join(" · ")}
                  </span>
                ) : <span className={styles.normalReason}>状态正常</span>}
              </td>
              <td data-label="操作"><Link href={`/chat?roomId=room-chat-${student.studentId}`} className={styles.chatLink}>进入聊天室 →</Link></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function StatusBadge({ tone, children }: { tone: string; children: React.ReactNode }) {
  return <span className={`${styles.statusBadge} ${styles[`status_${tone}`] ?? ""}`}>{children}</span>;
}
