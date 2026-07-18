"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  getTeacherDashboard,
  type TeacherDashboard,
} from "../../lib/api-client";
import styles from "./teacher-dashboard.module.css";

type TeacherDashboardProps = {
  initialDashboard: TeacherDashboard;
  dayId: string;
  token: string;
  initiallyDegraded?: boolean;
};

const REFRESH_INTERVAL_MS = 30_000;

const reasonLabels: Record<
  TeacherDashboard["attention"][number]["reasons"][number],
  string
> = {
  help_blocked: "环境或流程阻塞",
  help_requested: "正在请求老师协助",
  review_needs_teacher: "评审需要老师接管",
  agent_failed: "Agent 任务执行失败",
  agent_needs_teacher: "Agent 等待老师处理",
  overdue_not_submitted: "已逾期仍未提交",
};

export function TeacherDashboardPanel({
  initialDashboard,
  dayId,
  token,
  initiallyDegraded = false,
}: TeacherDashboardProps) {
  const router = useRouter();
  const [dashboard, setDashboard] = useState(initialDashboard);
  const [stale, setStale] = useState(initiallyDegraded);
  const [refreshing, setRefreshing] = useState(false);

  const refreshDashboard = useCallback(async () => {
    setRefreshing(true);
    try {
      const next = await getTeacherDashboard(dayId, token);
      setDashboard(next);
      setStale(false);
      return true;
    } catch {
      setStale(true);
      return false;
    } finally {
      setRefreshing(false);
    }
  }, [dayId, token]);

  useEffect(() => {
    let intervalId: ReturnType<typeof setInterval> | undefined;
    const startPolling = () => {
      if (intervalId) clearInterval(intervalId);
      if (document.visibilityState !== "hidden") {
        intervalId = setInterval(() => void refreshDashboard(), REFRESH_INTERVAL_MS);
      }
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        if (intervalId) clearInterval(intervalId);
        intervalId = undefined;
        return;
      }
      void refreshDashboard();
      startPolling();
    };

    startPolling();
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      if (intervalId) clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [refreshDashboard]);

  async function handleManualRefresh() {
    if (await refreshDashboard()) router.refresh();
  }

  const progressBackground = useMemo(() => {
    const total = Math.max(1, dashboard.progress.total);
    const reviewed = (dashboard.progress.reviewed / total) * 360;
    const submitted = reviewed + (dashboard.progress.submitted / total) * 360;
    return `conic-gradient(#50d6ba 0deg ${reviewed}deg, #f8bd58 ${reviewed}deg ${submitted}deg, #42516d ${submitted}deg 360deg)`;
  }, [dashboard.progress]);

  const lastUpdated = new Date(dashboard.generatedAt).getTime() === 0
    ? "尚未同步"
    : new Intl.DateTimeFormat("zh-CN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      }).format(new Date(dashboard.generatedAt));

  const metrics = [
    { label: "真实学生", value: dashboard.summary.totalStudents, suffix: "人", tone: "blue" },
    { label: "Agent 在线", value: dashboard.summary.onlineAgents, suffix: "个", tone: "green" },
    { label: "当前 Day 完成", value: dashboard.summary.completionRate, suffix: "%", tone: "teal" },
    { label: "待处理评审", value: dashboard.summary.pendingReviews, suffix: "项", tone: "gold" },
    { label: "未领取求助", value: dashboard.summary.openHelpRequests, suffix: "条", tone: "purple" },
    { label: "需关注学生", value: dashboard.summary.attentionCount, suffix: "人", tone: "red" },
  ] as const;

  return (
    <section id="overview" className={styles.dashboard} aria-labelledby="dashboard-title">
      <div className={styles.headingRow}>
        <div>
          <span className={styles.eyebrow}>LIVE TEACHING OVERVIEW</span>
          <h2 id="dashboard-title" className={styles.title}>教学总览</h2>
          <p className={styles.subtitle}>
            {dashboard.scope.dayId.toUpperCase()} · {dashboard.scope.dayTitle}
          </p>
        </div>
        <div className={styles.syncArea}>
          <span className={stale ? styles.staleBadge : styles.liveBadge} role="status">
            <span aria-hidden="true">●</span>
            {stale ? "数据可能已过期" : `同步于 ${lastUpdated}`}
          </span>
          <button
            type="button"
            className={styles.refreshButton}
            onClick={() => void handleManualRefresh()}
            disabled={refreshing}
          >
            {refreshing ? "刷新中..." : "刷新全部"}
          </button>
        </div>
      </div>

      <div className={styles.metricGrid} aria-label="教学关键指标">
        {metrics.map((metric) => (
          <article key={metric.label} className={`${styles.metricCard} ${styles[metric.tone]}`}>
            <span className={styles.metricLabel}>{metric.label}</span>
            <strong className={styles.metricValue}>{metric.value}<small>{metric.suffix}</small></strong>
          </article>
        ))}
      </div>

      <div className={styles.visualGrid}>
        <article className={styles.chartCard}>
          <div className={styles.cardHeading}>
            <div>
              <span className={styles.cardEyebrow}>DAY PROGRESS</span>
              <h3>当前 Day 学习进度</h3>
            </div>
            <strong className={styles.chartBadge}>{dashboard.progress.completionRate}%</strong>
          </div>
          <div className={styles.donutLayout}>
            <div
              className={styles.donut}
              role="img"
              aria-label={`已评审 ${dashboard.progress.reviewed} 人，已提交 ${dashboard.progress.submitted} 人，未开始 ${dashboard.progress.notStarted} 人`}
              style={{ background: progressBackground }}
            >
              <span>{dashboard.progress.reviewed}<small>已评审</small></span>
            </div>
            <Legend
              items={[
                { label: "已评审", value: dashboard.progress.reviewed, color: "#50d6ba" },
                { label: "已提交", value: dashboard.progress.submitted, color: "#f8bd58" },
                { label: "未开始", value: dashboard.progress.notStarted, color: "#42516d" },
              ]}
            />
          </div>
        </article>

        <article className={styles.chartCard}>
          <div className={styles.cardHeading}>
            <div>
              <span className={styles.cardEyebrow}>REVIEW PIPELINE</span>
              <h3>评审处理状态</h3>
            </div>
            <Link href="#reviews" className={styles.cardLink}>进入评审中心 →</Link>
          </div>
          <DistributionBar
            label="评审状态分布"
            items={[
              { label: "AI 评审中", value: dashboard.reviews.queued, color: "#64b7ff" },
              { label: "待老师裁定", value: dashboard.reviews.pendingTeacherDecision, color: "#f8bd58" },
              { label: "需老师接管", value: dashboard.reviews.needsTeacher, color: "#ff6b7d" },
              { label: "今日已裁定", value: dashboard.reviews.reviewedToday, color: "#50d6ba" },
            ]}
          />
          <p className={styles.chartNote}>重点关注 {dashboard.reviews.flagged} 项，统计基于真实评审状态。</p>
        </article>

        <article className={styles.chartCard}>
          <div className={styles.cardHeading}>
            <div>
              <span className={styles.cardEyebrow}>AGENT READINESS</span>
              <h3>Agent 接入与运行</h3>
            </div>
            <Link href="#tasks" className={styles.cardLink}>进入任务区 →</Link>
          </div>
          <DistributionBar
            label="Agent 接入状态分布"
            items={[
              { label: "工作中", value: dashboard.agents.working, color: "#50d6ba" },
              { label: "在线", value: dashboard.agents.online, color: "#64b7ff" },
              { label: "离线", value: dashboard.agents.offline, color: "#8998b5" },
              { label: "未接入", value: dashboard.agents.notConnected, color: "#42516d" },
            ]}
          />
          <div className={styles.taskFacts}>
            <span>排队 {dashboard.agents.tasks.queued}</span>
            <span>运行 {dashboard.agents.tasks.running}</span>
            <span>失败 {dashboard.agents.tasks.failed}</span>
            <span>需接管 {dashboard.agents.tasks.needsTeacher}</span>
          </div>
        </article>

        <article className={`${styles.chartCard} ${styles.attentionCard}`}>
          <div className={styles.cardHeading}>
            <div>
              <span className={styles.cardEyebrow}>ACTION REQUIRED</span>
              <h3>需关注学生</h3>
            </div>
            <strong className={styles.attentionCount}>{dashboard.attention.length}</strong>
          </div>
          {dashboard.attention.length === 0 ? (
            <p className={styles.emptyState}>当前没有明确异常，继续关注课堂进度即可。</p>
          ) : (
            <ul className={styles.attentionList}>
              {dashboard.attention.slice(0, 5).map((item) => (
                <li key={item.studentId} className={styles.attentionItem}>
                  <span className={item.severity === "critical" ? styles.criticalMark : styles.warningMark} aria-hidden="true">!</span>
                  <span className={styles.attentionCopy}>
                    <strong>{item.displayName}</strong>
                    <small>{item.reasons.map((reason) => reasonLabels[reason]).join(" · ")}</small>
                  </span>
                  <Link href={`/chat?roomId=room-chat-${item.studentId}`}>查看 →</Link>
                </li>
              ))}
            </ul>
          )}
        </article>
      </div>
    </section>
  );
}

type DistributionItem = { label: string; value: number; color: string };

function DistributionBar({ label, items }: { label: string; items: DistributionItem[] }) {
  const total = items.reduce((sum, item) => sum + item.value, 0);
  return (
    <div>
      <div
        className={styles.distributionBar}
        role="img"
        aria-label={`${label}：${items.map((item) => `${item.label} ${item.value}`).join("，")}`}
      >
        {items.map((item) => (
          <span
            key={item.label}
            style={{
              width: total === 0 ? 0 : `${(item.value / total) * 100}%`,
              background: item.color,
            }}
          />
        ))}
        {total === 0 ? <span className={styles.emptyBar} /> : null}
      </div>
      <Legend items={items} />
    </div>
  );
}

function Legend({ items }: { items: DistributionItem[] }) {
  return (
    <ul className={styles.legend}>
      {items.map((item) => (
        <li key={item.label}>
          <span className={styles.legendDot} style={{ background: item.color }} aria-hidden="true" />
          <span>{item.label}</span>
          <strong>{item.value}</strong>
        </li>
      ))}
    </ul>
  );
}
