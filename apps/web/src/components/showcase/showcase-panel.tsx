"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  getShowcaseLeaderboard,
  getShowcaseReviewable,
  rateShowcaseWork,
  submitShowcaseWork,
  type ShowcaseLeaderboardPayload,
  type ShowcaseReviewablePayloadData
} from "../../lib/api-client";
import { loadSession } from "../../lib/session";

type ShowcaseTab = "rank" | "rate";

export function ShowcasePanel({ dayId }: { dayId: string }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<ShowcaseTab>("rank");
  const [leaderboard, setLeaderboard] = useState<ShowcaseLeaderboardPayload | null>(null);
  const [reviewable, setReviewable] = useState<ShowcaseReviewablePayloadData | null>(null);
  const [projectUrl, setProjectUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function refresh() {
    const session = loadSession();
    if (!session) return;
    setLoading(true);
    try {
      const [nextLeaderboard, nextReviewable] = await Promise.all([
        getShowcaseLeaderboard(dayId, session.token),
        getShowcaseReviewable(dayId, session.token)
      ]);
      setLeaderboard(nextLeaderboard);
      setReviewable(nextReviewable);
      setProjectUrl(nextLeaderboard.viewerWork?.projectUrl ?? "");
    } catch {
      setMessage("作品榜暂时无法同步，请稍后重试。");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (open) void refresh();
  }, [open, dayId]);

  async function submitProjectUrl(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const session = loadSession();
    if (!session) return;
    setSaving(true);
    setMessage(null);
    try {
      await submitShowcaseWork(dayId, projectUrl, session.token);
      setMessage("作品网址已保存，等待匿名审美评分。");
      await refresh();
    } catch {
      setMessage("网址保存失败：请确认已确认网站任务，并填写可访问的 http/https 地址。");
    } finally {
      setSaving(false);
    }
  }

  async function submitRating(workId: string, score: number, comment: string) {
    const session = loadSession();
    if (!session) return;
    setSaving(true);
    setMessage(null);
    try {
      await rateShowcaseWork(workId, { score, ...(comment.trim() ? { comment: comment.trim() } : {}) }, session.token);
      setMessage("匿名审美评分已保存。");
      await refresh();
    } catch {
      setMessage("评分提交失败，请稍后重试。");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-label="作品榜入口" style={entryStyle}>
      <button type="button" aria-label="打开作品榜" onClick={() => setOpen(true)} style={entryButtonStyle}>
        <span aria-hidden="true" style={entryIconStyle}>★</span>
        <span>
          <small style={entryKickerStyle}>SHOWCASE</small>
          <strong style={entryTitleStyle}>作品榜</strong>
        </span>
      </button>

      {open ? (
        <div role="dialog" aria-modal="true" aria-label="作品榜窗口" style={overlayStyle}>
          <section style={windowStyle}>
            <header style={headerStyle}>
              <div>
                <small style={kickerStyle}>HUMAN AESTHETIC REVIEW</small>
                <h2 style={titleStyle}>作品榜</h2>
                <p style={subtitleStyle}>纯人工审美评分：学生与老师评分各占 50%。</p>
              </div>
              <button type="button" aria-label="关闭作品榜" onClick={() => setOpen(false)} style={closeButtonStyle}>×</button>
            </header>

            <nav aria-label="作品榜功能" style={tabBarStyle}>
              <button type="button" onClick={() => setTab("rank")} style={tab === "rank" ? activeTabStyle : tabStyle}>排行榜</button>
              <button type="button" onClick={() => setTab("rate")} style={tab === "rate" ? activeTabStyle : tabStyle}>匿名评分</button>
            </nav>

            {loading ? <p style={statusStyle}>正在同步作品榜…</p> : null}
            {message ? <p role="status" style={statusStyle}>{message}</p> : null}

            {tab === "rank" ? (
              <div style={contentStyle}>
                {leaderboard?.canSubmitWork ? (
                  <form onSubmit={submitProjectUrl} style={submitFormStyle}>
                    <label htmlFor="showcase-project-url" style={labelStyle}>我的作品网址</label>
                    <div style={formRowStyle}>
                      <input
                        id="showcase-project-url"
                        type="url"
                        required
                        placeholder="https://your-project.example.com"
                        value={projectUrl}
                        onChange={(event) => setProjectUrl(event.target.value)}
                        style={inputStyle}
                      />
                      <button type="submit" disabled={saving} style={primaryButtonStyle}>{saving ? "保存中…" : "保存网址"}</button>
                    </div>
                  </form>
                ) : leaderboard && !leaderboard.viewerWork ? (
                  <p style={hintStyle}>确认今日网站任务后，才能把自己的作品 URL 加入作品榜。</p>
                ) : null}

                {leaderboard?.entries.length ? (
                  <div style={listStyle}>
                    {leaderboard.entries.map((entry) => (
                      <article key={entry.id} style={entryCardStyle}>
                        <div style={rankStyle}>{entry.rank ? `#${entry.rank}` : "待评"}</div>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <strong style={workTitleStyle}>{entry.projectTitle}</strong>
                          <span style={authorStyle}>{entry.studentName}</span>
                          <a href={entry.projectUrl} target="_blank" rel="noreferrer" style={linkStyle}>访问作品 ↗</a>
                          {entry.comments.map((comment) => (
                            <p key={comment.id} style={commentStyle}>匿名评语：{comment.comment}</p>
                          ))}
                        </div>
                        <div style={scoreStyle}>
                          <b>{entry.finalScore === null ? "待评分" : entry.finalScore.toFixed(1)}</b>
                          <span>{entry.studentRatingCount} 位同学 · {entry.teacherRatingCount} 位老师</span>
                        </div>
                      </article>
                    ))}
                  </div>
                ) : !loading ? <p style={hintStyle}>还没有作品加入。先提交自己的网站 URL 吧。</p> : null}
              </div>
            ) : (
              <div style={contentStyle}>
                <p style={hintStyle}>评分时不显示作者姓名。请按你的真实审美打 1～5 分，可留下匿名评语。</p>
                {reviewable?.entries.length ? reviewable.entries.map((entry) => (
                  <RatingCard key={entry.id} entry={entry} disabled={saving} onSubmit={submitRating} />
                )) : !loading ? <p style={hintStyle}>暂时没有可匿名评分的作品。</p> : null}
              </div>
            )}
          </section>
        </div>
      ) : null}
    </section>
  );
}

function RatingCard({
  entry,
  disabled,
  onSubmit
}: {
  entry: ShowcaseReviewablePayloadData["entries"][number];
  disabled: boolean;
  onSubmit: (workId: string, score: number, comment: string) => Promise<void>;
}) {
  const [score, setScore] = useState(entry.myRating?.score ?? 5);
  const [comment, setComment] = useState(entry.myRating?.comment ?? "");

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void onSubmit(entry.id, score, comment);
      }}
      style={ratingCardStyle}
    >
      <strong style={workTitleStyle}>{entry.projectTitle}</strong>
      <a href={entry.projectUrl} target="_blank" rel="noreferrer" style={linkStyle}>打开匿名作品 ↗</a>
      <div style={ratingRowStyle}>
        <label style={labelStyle}>
          审美评分
          <select value={score} onChange={(event) => setScore(Number(event.target.value))} style={selectStyle}>
            {[1, 2, 3, 4, 5].map((value) => <option key={value} value={value}>{value} 分</option>)}
          </select>
        </label>
        <button type="submit" disabled={disabled} style={primaryButtonStyle}>{disabled ? "提交中…" : "匿名提交"}</button>
      </div>
      <label style={labelStyle}>
        匿名评语（可选）
        <textarea value={comment} maxLength={300} onChange={(event) => setComment(event.target.value)} style={textareaStyle} placeholder="说说你看到的视觉亮点或建议" />
      </label>
    </form>
  );
}

const entryStyle = { position: "absolute" as const, top: "118px", right: "16px", zIndex: 32 };
const entryButtonStyle = { display: "flex", alignItems: "center", gap: 8, minHeight: 40, padding: "7px 11px", border: "1px solid rgba(244,114,182,.55)", borderRadius: 5, background: "linear-gradient(145deg, rgba(74,16,58,.96), rgba(29,9,35,.96))", boxShadow: "0 4px 0 rgba(33,6,25,.72)", color: "#fff1f7", cursor: "pointer" };
const entryIconStyle = { display: "grid", width: 23, height: 23, placeItems: "center", border: "1px solid rgba(251,207,232,.7)", borderRadius: 3, color: "#fbcfe8", background: "rgba(190,24,93,.38)", fontFamily: "var(--font-pixel)" };
const entryKickerStyle = { display: "block", color: "#f9a8d4", fontFamily: "var(--font-pixel)", fontSize: 7, letterSpacing: ".14em" };
const entryTitleStyle = { display: "block", color: "#fff", fontFamily: "var(--font-pixel)", fontSize: 10, marginTop: 2 };
const overlayStyle = { position: "fixed" as const, inset: 0, zIndex: 80, display: "grid", placeItems: "center", padding: 16, background: "rgba(2,6,23,.72)", backdropFilter: "blur(6px)" };
const windowStyle = { width: "min(760px, 100%)", maxHeight: "min(760px, calc(100vh - 32px))", overflowY: "auto" as const, padding: 18, border: "1px solid rgba(244,114,182,.4)", borderTop: "3px solid #f472b6", borderRadius: 8, background: "linear-gradient(145deg, #17122a, #090d1d)", boxShadow: "0 22px 64px rgba(0,0,0,.55)", color: "#f8fafc" };
const headerStyle = { display: "flex", justifyContent: "space-between", gap: 16, alignItems: "flex-start" };
const kickerStyle = { display: "block", color: "#f9a8d4", fontFamily: "var(--font-pixel)", fontSize: 9, letterSpacing: ".14em" };
const titleStyle = { margin: "4px 0", fontFamily: "var(--font-pixel)", fontSize: 22, color: "#fff" };
const subtitleStyle = { margin: 0, color: "#cbd5e1", fontSize: 12, lineHeight: 1.5 };
const closeButtonStyle = { width: 32, height: 32, border: "1px solid rgba(251,207,232,.35)", borderRadius: 4, background: "rgba(190,24,93,.16)", color: "#fce7f3", cursor: "pointer", fontSize: 22, lineHeight: 1 };
const tabBarStyle = { display: "flex", gap: 8, marginTop: 16, borderBottom: "1px solid rgba(148,163,184,.2)", paddingBottom: 10 };
const tabStyle = { padding: "7px 10px", borderWidth: 1, borderStyle: "solid", borderColor: "rgba(148,163,184,.28)", borderRadius: 4, background: "rgba(15,23,42,.55)", color: "#cbd5e1", cursor: "pointer", fontWeight: 800 };
const activeTabStyle = { ...tabStyle, borderColor: "rgba(244,114,182,.65)", background: "rgba(190,24,93,.25)", color: "#fff1f7" };
const contentStyle = { display: "grid", gap: 12, marginTop: 14 };
const statusStyle = { margin: "12px 0 0", color: "#fde68a", fontSize: 12, lineHeight: 1.5 };
const hintStyle = { margin: 0, padding: "10px 12px", border: "1px solid rgba(148,163,184,.22)", borderRadius: 5, color: "#cbd5e1", background: "rgba(15,23,42,.48)", fontSize: 12, lineHeight: 1.5 };
const submitFormStyle = { display: "grid", gap: 7, padding: 12, border: "1px solid rgba(74,222,128,.25)", borderRadius: 6, background: "rgba(6,78,59,.13)" };
const formRowStyle = { display: "flex", gap: 8, flexWrap: "wrap" as const };
const labelStyle = { display: "grid", gap: 5, color: "#cbd5e1", fontSize: 12, fontWeight: 700 };
const inputStyle = { flex: "1 1 260px", minWidth: 0, minHeight: 36, padding: "7px 9px", border: "1px solid rgba(148,163,184,.35)", borderRadius: 4, background: "#080d1a", color: "#f8fafc" };
const primaryButtonStyle = { minHeight: 36, padding: "7px 11px", border: "1px solid rgba(244,114,182,.7)", borderRadius: 4, background: "#be185d", color: "#fff", cursor: "pointer", fontWeight: 800 };
const listStyle = { display: "grid", gap: 8 };
const entryCardStyle = { display: "flex", alignItems: "flex-start", gap: 10, padding: 12, border: "1px solid rgba(148,163,184,.2)", borderRadius: 6, background: "rgba(15,23,42,.56)" };
const rankStyle = { minWidth: 40, paddingTop: 2, color: "#f9a8d4", fontFamily: "var(--font-pixel)", fontSize: 11 };
const workTitleStyle = { display: "block", color: "#fff", fontSize: 14 };
const authorStyle = { display: "block", marginTop: 3, color: "#cbd5e1", fontSize: 12 };
const linkStyle = { display: "inline-block", marginTop: 5, color: "#f9a8d4", fontSize: 12, fontWeight: 800, textDecoration: "none" };
const commentStyle = { margin: "7px 0 0", color: "#cbd5e1", fontSize: 12, lineHeight: 1.5 };
const scoreStyle = { display: "grid", minWidth: 90, gap: 4, textAlign: "right" as const };
const ratingCardStyle = { display: "grid", gap: 9, padding: 13, border: "1px solid rgba(244,114,182,.26)", borderRadius: 6, background: "rgba(81,10,52,.13)" };
const ratingRowStyle = { display: "flex", justifyContent: "space-between", gap: 10, alignItems: "end", flexWrap: "wrap" as const };
const selectStyle = { minHeight: 34, padding: "6px 8px", border: "1px solid rgba(148,163,184,.35)", borderRadius: 4, background: "#080d1a", color: "#f8fafc" };
const textareaStyle = { minHeight: 68, padding: 8, border: "1px solid rgba(148,163,184,.35)", borderRadius: 4, background: "#080d1a", color: "#f8fafc", resize: "vertical" as const };
