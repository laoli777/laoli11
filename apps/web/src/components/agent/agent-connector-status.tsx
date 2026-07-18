"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { getAgentConnectorProfileSafe, type AgentConnectorProfile } from "../../lib/api-client";
import { loadSession } from "../../lib/session";

const AGENT_CONNECTOR_STATUS_REFRESH_MS = 5_000;
const AGENT_CONNECTOR_CONNECTING_REFRESH_MS = 1_000;
const AGENT_CONNECTOR_CONNECTING_WATCH_MS = 120_000;

export const AGENT_CONNECTOR_WATCH_EVENT = "agent-connector:watch-connection";

export type AgentConnectorStatusSnapshot = {
  profile: AgentConnectorProfile | null;
  degraded: boolean;
  online: boolean;
  resolved: boolean;
};

const AgentConnectorStatusContext = createContext<AgentConnectorStatusSnapshot | undefined>(undefined);

export function AgentConnectorStatusProvider({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<AgentConnectorStatusSnapshot>({
    profile: null,
    degraded: false,
    online: false,
    resolved: false
  });

  useEffect(() => {
    const session = loadSession();
    if (!session) return;
    const token = session.token;
    let disposed = false;
    let refreshRevision = 0;
    let connectingWatchUntil = 0;
    let refreshTimer: number | undefined;

    async function refresh() {
      const revision = ++refreshRevision;
      const result = await getAgentConnectorProfileSafe(token);
      if (disposed || revision !== refreshRevision) return;
      setSnapshot({
        profile: result.data,
        degraded: result.degraded,
        online: result.data?.status === "online",
        resolved: true
      });
      scheduleRefresh(
        connectingWatchUntil > Date.now() && result.data?.status !== "online"
          ? AGENT_CONNECTOR_CONNECTING_REFRESH_MS
          : AGENT_CONNECTOR_STATUS_REFRESH_MS
      );
    }

    function scheduleRefresh(delay: number) {
      if (disposed) return;
      if (refreshTimer !== undefined) window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => void refresh(), delay);
    }

    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };

    const watchConnection = () => {
      connectingWatchUntil = Date.now() + AGENT_CONNECTOR_CONNECTING_WATCH_MS;
      void refresh();
    };

    void refresh();
    window.addEventListener("focus", refreshWhenVisible);
    window.addEventListener(AGENT_CONNECTOR_WATCH_EVENT, watchConnection);
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      disposed = true;
      if (refreshTimer !== undefined) window.clearTimeout(refreshTimer);
      window.removeEventListener("focus", refreshWhenVisible);
      window.removeEventListener(AGENT_CONNECTOR_WATCH_EVENT, watchConnection);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, []);

  return (
    <AgentConnectorStatusContext.Provider value={snapshot}>
      {children}
    </AgentConnectorStatusContext.Provider>
  );
}

export function useAgentConnectorStatus() {
  return useContext(AgentConnectorStatusContext);
}
