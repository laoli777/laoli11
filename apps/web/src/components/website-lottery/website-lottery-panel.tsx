"use client";

import { useEffect, useState } from "react";
import {
  getWebsiteLottery,
  type WebsiteLotteryPayload
} from "../../lib/api-client";
import { loadSession } from "../../lib/session";
import { useAgentConnectorStatus } from "../agent/agent-connector-status";

const LOTTERY_STATUS_REFRESH_MS = 5_000;
const LOTTERY_UNAVAILABLE_MESSAGE = "网站任务抽取暂不可用，请稍后重试。";

export function WebsiteLotteryPanel({ dayId }: { dayId: string }) {
  const sharedConnectorStatus = useAgentConnectorStatus();
  const [payload, setPayload] = useState<WebsiteLotteryPayload | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const session = loadSession();
    if (!session || session.user.role !== "student") return;
    const token = session.token;

    let disposed = false;
    let refreshRevision = 0;

    async function refresh(showError = false) {
      const revision = ++refreshRevision;
      try {
        const nextPayload = await getWebsiteLottery(dayId, token);
        if (disposed || revision !== refreshRevision) return;
        setPayload(nextPayload);
        setMessage((current) => current === LOTTERY_UNAVAILABLE_MESSAGE ? null : current);
      } catch {
        if (!disposed && revision === refreshRevision && showError) {
          setMessage(LOTTERY_UNAVAILABLE_MESSAGE);
        }
      }
    }

    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };

    void refresh(true);
    const timer = window.setInterval(() => void refresh(), LOTTERY_STATUS_REFRESH_MS);
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      disposed = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [dayId]);

  const drawResult = payload?.draw;
  const dayLabel = dayId.replace(/^day-/i, "DAY ");
  const hasOptions = (payload?.options.length ?? 0) > 0;
  const sharedStatusUsable = sharedConnectorStatus?.resolved && !sharedConnectorStatus.degraded;
  const agentOnline = sharedStatusUsable
    ? sharedConnectorStatus.online
    : payload?.agentOnline ?? false;
  const connectorState = sharedConnectorStatus && !sharedConnectorStatus.resolved
    ? "loading"
    : !payload && !sharedConnectorStatus?.resolved
    ? "loading"
    : sharedStatusUsable
      ? sharedConnectorStatus.profile?.status === "online"
        ? "online"
        : sharedConnectorStatus.profile?.status === "revoked"
          ? "revoked"
          : sharedConnectorStatus.profile
            ? "offline"
            : "missing"
      : agentOnline
        ? "online"
        : sharedConnectorStatus?.profile
          ? sharedConnectorStatus.profile.status === "revoked" ? "revoked" : "offline"
          : payload ? "missing" : "loading";
  const connectorStatusLabel = {
    loading: "Connector：正在同步",
    missing: "Connector：未接入",
    offline: "Connector：已接入（离线）",
    revoked: "Connector：原连接已撤销",
    online: "Connector：已接入（在线）",
  }[connectorState];
  const compactTaskLabel = drawResult?.confirmation === 1
    ? "网站任务已确认"
    : drawResult?.confirmation === 0
      ? "可以重新抽取"
      : drawResult
        ? "等待任务确认"
    : payload && !hasOptions
      ? "网站任务待配置"
      : connectorState === "online"
        ? "Connector 在线 · 未抽取"
        : connectorState === "offline"
          ? "有任务 · Connector 离线"
          : connectorState === "revoked"
            ? "有任务 · Connector 已撤销"
            : connectorState === "missing"
              ? "有任务 · Connector 未接入"
              : "同步 Connector";

  return (
    <section
      aria-label="Day 网站任务抽取"
      className="world-reward-panel"
      data-expanded={expanded}
      data-placement="below-zone-navigation"
    >
      <button
        type="button"
        aria-controls="website-lottery-reward-content"
        aria-expanded={expanded}
        aria-label={expanded ? "收起今日网站任务" : "展开今日网站任务"}
        className="world-reward-toggle"
        onClick={() => setExpanded((current) => !current)}
      >
        <span className="world-reward-task" aria-hidden="true" />
        <span className="world-reward-toggle__copy">
          <small>WEBSITE TASK</small>
          <strong>{compactTaskLabel}</strong>
        </span>
        <span className="world-reward-toggle__chevron" aria-hidden="true">
          {expanded ? "−" : "+"}
        </span>
      </button>

      {expanded ? (
        <div id="website-lottery-reward-content" className="world-reward-card">
          <span style={eyebrowStyle}>{dayLabel} / WEBSITE TASK</span>
          <h2 style={titleStyle}>抽取今天要完成的网站任务</h2>
          <p
            data-connector-state={connectorState}
            style={{
              ...connectorStatusStyle,
              color: connectorState === "online"
                ? "#86efac"
                : connectorState === "missing" || connectorState === "revoked"
                  ? "#fca5a5"
                  : "#fde68a",
            }}
          >
            <span aria-hidden="true">●</span> {connectorStatusLabel}
          </p>
          {drawResult?.confirmation === 1 ? (
            <div style={resultStyle}>
              <strong>{drawResult.customContent || drawResult.option.label}</strong>
              <p>{drawResult.option.description || "按照老师说明完成这个网站任务。"}</p>
              <p style={confirmedStyle}>已在本地 Agent 会话输入 1 确认网站任务，老师端已收到结果。</p>
            </div>
          ) : drawResult?.confirmation === 0 ? (
            <div style={resultStyle}>
              <strong>当前网站任务未确认</strong>
              <p>你已在本地 Agent 会话输入 0，不确认“{drawResult.option.label}”。回到同一会话再次输入“网站任务”即可重抽。</p>
            </div>
          ) : drawResult ? (
            <div style={resultStyle}>
              <strong>待确认任务：{drawResult.option.label}</strong>
              <p>{drawResult.option.description || "按照老师说明完成这个网站任务。"}</p>
              <p style={conversationHintStyle}>
                {drawResult.option.requiresCustomInput
                  ? "回到本地 Connector 会话输入自定义内容，再输入 1 确认；输入 0 表示不确认。"
                  : "回到本地 Connector 会话输入 1 确认，或输入 0 不确认。"}
              </p>
            </div>
          ) : (
            <>
              <p style={copyStyle}>
                {!payload
                  ? "正在同步主城区网站任务状态。"
                  : !hasOptions
                    ? "网站任务入口会一直展示在主城区；老师配置任务后，在线 Agent 才能抽取。"
                    : connectorState === "missing"
                      ? `任务池已有 ${payload.options.length} 个网站任务。当前账号尚未绑定 Connector。`
                    : connectorState === "offline" || connectorState === "revoked"
                      ? `当前账号已有 Connector 记录，但现在不可用；重新接入并保持在线后才能抽取。`
                      : `Agent 已在线。回到本地 Connector 会话输入“网站任务、抽奖、任务抽取或抽网站”，系统会返回候选；输入 1 确认、2 自定义、0 不确认。`}
              </p>
              <div style={{ ...conversationHintStyle, ...(connectorState !== "online" || !hasOptions ? disabledButtonStyle : {}) }}>
                {!payload
                  ? "同步网站任务中..."
                  : !hasOptions
                    ? "网站任务池待配置"
                    : connectorState === "missing"
                      ? "当前账号未接入 Connector"
                      : connectorState === "offline"
                        ? "Connector 已接入，但当前离线"
                        : connectorState === "revoked"
                          ? "Connector 原连接已撤销，请重新接入"
                      : "本地会话命令：网站任务 / 抽奖 / 任务抽取 / 抽网站 → 1 确认 / 2 自定义 / 0 不确认"}
              </div>
            </>
          )}
          {message ? <p role="status" style={messageStyle}>{message}</p> : null}
        </div>
      ) : null}
    </section>
  );
}

const eyebrowStyle = { display: "block", color: "#fde68a", fontSize: "10px", fontWeight: 800, letterSpacing: ".15em" };
const titleStyle = { margin: "6px 0", color: "#fff", fontSize: "17px" };
const copyStyle = { margin: "8px 0 12px", color: "#fde68a", fontSize: "13px", lineHeight: 1.5 };
const resultStyle = { marginTop: "10px", padding: "11px", borderRadius: "5px", background: "rgba(2,6,23,.46)", border: "1px solid rgba(253,230,138,.28)" };
const disabledButtonStyle = { opacity: 0.62, cursor: "not-allowed" };
const conversationHintStyle = { padding: "9px 11px", border: "1px solid rgba(253,230,138,.36)", borderRadius: 4, background: "rgba(120,83,8,.26)", color: "#fff7cc", fontSize: 12, lineHeight: 1.5, fontWeight: 700 };
const confirmedStyle = { margin: "9px 0 0", color: "#86efac", fontSize: 12, lineHeight: 1.5 };
const connectorStatusStyle = { display: "flex", alignItems: "center", gap: 6, margin: "8px 0", fontSize: 12, fontWeight: 800 };
const messageStyle = { margin: "10px 0 0", color: "#fef3c7", fontSize: "12px" };
