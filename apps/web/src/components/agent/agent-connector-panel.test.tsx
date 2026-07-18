import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentConnectorPanel } from "./agent-connector-panel";
import { AgentConnectorStatusProvider } from "./agent-connector-status";
import { WebsiteLotteryPanel } from "../website-lottery/website-lottery-panel";

describe("AgentConnectorPanel", () => {
  beforeEach(() => {
    window.localStorage.setItem(
      "agent-guild-session",
      JSON.stringify({
        token: "session_student-1",
        user: { id: "student-1", role: "student", displayName: "Lin" }
      })
    );
  });

  afterEach(() => {
    window.localStorage.clear();
    Reflect.deleteProperty(navigator, "clipboard");
    Reflect.deleteProperty(document, "execCommand");
    vi.restoreAllMocks();
  });

  it("generates one connection credential from the student's office", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/agent-connectors/me")) {
        return { ok: true, json: async () => null } as Response;
      }
      if (url.endsWith("/agent-connectors/pairing")) {
        return {
          ok: true,
          json: async () => ({
            connectionCredential: "agc1.credential-payload.signature",
            expiresAt: "2026-07-12T04:10:00.000Z",
            bootstrap: {
              version: 1,
              apiBaseUrl: "http://192.168.3.200:3001",
              connectorDownloadUrl: "http://192.168.3.200:3001/agent-connectors/download",
              defaultDayId: "day-1",
              installSteps: ["下载便携包", "安装依赖"],
              interactions: []
            }
          })
        } as Response;
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(<AgentConnectorPanel dayId="day-1" />);

    fireEvent.click(await screen.findByRole("button", { name: "接入我的 Agent" }));
    expect(screen.getByLabelText("Agent 接入详情，可上下滚动")).toHaveStyle({
      maxHeight: "calc(100vh - 152px)",
      overflowY: "auto"
    });
    fireEvent.click(screen.getByRole("button", { name: "生成连接凭证" }));

    const credentialPreview = await screen.findByLabelText("连接凭证预览");
    expect(credentialPreview).toHaveTextContent("…");
    expect(credentialPreview).not.toHaveTextContent("agc1.credential-payload.signature");
    expect(screen.queryByText("agc1.credential-payload.signature")).not.toBeInTheDocument();
    expect(
      screen.getByText("备用：查看一次复制的全部内容").closest("details")
    ).not.toHaveAttribute("open");
    expect(screen.getByRole("link", { name: "备用下载链接" })).toHaveAttribute(
      "href",
      "http://192.168.3.200:3001/agent-connectors/download"
    );
    expect(screen.getByText("只需 1 步完成接入")).toBeInTheDocument();
    expect(screen.getByText(/凭证 10 分钟内有效且只能使用一次/)).toBeInTheDocument();
    expect(screen.getByText(/一次粘贴给本地 Codex 或 Claude/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "一键复制全部接入说明" })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "复制完整启动命令" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "复制给 Agent 的完整说明" })).not.toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledWith(
      "http://localhost:3001/agent-connectors/pairing",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Authorization: "Bearer session_student-1"
        })
      })
    );
  });

  it("refreshes the shared status immediately while a new Connector is connecting", async () => {
    let profileRequests = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/agent-connectors/me")) {
        profileRequests += 1;
        return {
          ok: true,
          json: async () => profileRequests === 1
            ? null
            : {
                connectorId: "connector-fast",
                agentSessionId: "session-fast",
                provider: "codex-cli",
                clientName: "lin-mac",
                status: "online",
                capabilities: ["events", "agent-task"],
                connectedAt: "2026-07-16T01:00:00.000Z",
                lastSeenAt: "2026-07-16T01:00:00.000Z"
              }
        } as Response;
      }
      if (url.endsWith("/agent-connectors/pairing")) {
        return {
          ok: true,
          json: async () => ({
            connectionCredential: "agc1.fast-connect.signature",
            expiresAt: "2026-07-16T01:10:00.000Z"
          })
        } as Response;
      }
      if (url.includes("/agent-connectors/events")) {
        return { ok: true, json: async () => [] } as Response;
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(
      <AgentConnectorStatusProvider>
        <AgentConnectorPanel dayId="day-1" />
      </AgentConnectorStatusProvider>
    );
    await waitFor(() => expect(profileRequests).toBe(1));

    fireEvent.click(screen.getByRole("button", { name: "接入我的 Agent" }));
    fireEvent.click(screen.getByRole("button", { name: "生成连接凭证" }));

    expect(await screen.findByText("Codex CLI · 在线")).toBeInTheDocument();
    expect(profileRequests).toBe(2);
  });

  it("copies a complete handoff message that another Agent can understand", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText }
    });
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/agent-connectors/me")) {
        return { ok: true, json: async () => null } as Response;
      }
      if (url.endsWith("/agent-connectors/pairing")) {
        return {
          ok: true,
          json: async () => ({
            connectionCredential: "agc1.agent-handoff.signature",
            expiresAt: "2026-07-15T16:00:00.000Z",
            bootstrap: {
              version: 1,
              apiBaseUrl: "http://192.168.3.200:3001",
              connectorDownloadUrl: "http://192.168.3.200:3001/agent-connectors/download",
              defaultDayId: "day-1",
              installSteps: [
                "curl -fL 'http://192.168.3.200:3001/agent-connectors/download' -o agent-guild-connector.tar.gz",
                "cd agent-guild-connector && AGENT_GUILD_CONNECTION_CREDENTIAL='<页面刚生成的新凭证>' node dist/cli.js"
              ],
              interactions: []
            }
          })
        } as Response;
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(<AgentConnectorPanel dayId="day-1" />);
    fireEvent.click(await screen.findByRole("button", { name: "接入我的 Agent" }));
    fireEvent.click(screen.getByRole("button", { name: "生成连接凭证" }));
    fireEvent.click(await screen.findByRole("button", { name: "一键复制全部接入说明" }));

    await screen.findByRole("button", { name: "全部接入说明已复制" });
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("请一次性完成 Agent Guild 接入"));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("不要要求用户再次复制或粘贴其他内容"));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("如果当前目录存在 pnpm-workspace.yaml"));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("如果当前目录不存在 pnpm-workspace.yaml"));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("agc1.agent-handoff.signature"));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("agent-connectors/download"));
    expect(writeText).toHaveBeenCalledWith(expect.not.stringContaining("<页面刚生成的新凭证>"));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("Codex CLI · 在线"));
  });

  it("copies the connector command on an HTTP LAN page without Clipboard API", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: undefined
    });
    const execCommand = vi.fn(() => true);
    Object.defineProperty(document, "execCommand", {
      configurable: true,
      value: execCommand
    });
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/agent-connectors/me")) {
        return { ok: true, json: async () => null } as Response;
      }
      if (url.endsWith("/agent-connectors/pairing")) {
        return {
          ok: true,
          json: async () => ({
            connectionCredential: "agc1.lan-credential.signature",
            expiresAt: "2026-07-15T16:00:00.000Z"
          })
        } as Response;
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(<AgentConnectorPanel dayId="day-1" />);
    fireEvent.click(await screen.findByRole("button", { name: "接入我的 Agent" }));
    fireEvent.click(screen.getByRole("button", { name: "生成连接凭证" }));
    await screen.findByLabelText("连接凭证预览");
    fireEvent.click(screen.getByRole("button", { name: "一键复制全部接入说明" }));

    await screen.findByRole("button", { name: "全部接入说明已复制" });
    expect(execCommand).toHaveBeenCalledWith("copy");
  });

  it("uses the HttpOnly session cookie when production storage omits the token", async () => {
    window.localStorage.setItem(
      "agent-guild-session",
      JSON.stringify({
        token: "",
        user: { id: "student-real", role: "student", displayName: "真实学生" }
      })
    );
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/agent-connectors/me")) {
        return { ok: true, json: async () => null } as Response;
      }
      if (url.endsWith("/agent-connectors/pairing")) {
        return {
          ok: true,
          json: async () => ({
            connectionCredential: "agc1.cookie-session.signature",
            expiresAt: "2026-07-15T16:00:00.000Z"
          })
        } as Response;
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(<AgentConnectorPanel dayId="day-1" />);
    fireEvent.click(await screen.findByRole("button", { name: "接入我的 Agent" }));
    fireEvent.click(screen.getByRole("button", { name: "生成连接凭证" }));

    expect(await screen.findByLabelText("连接凭证预览")).toHaveTextContent("…");
    expect(fetchSpy).toHaveBeenCalledWith(
      "http://localhost:3001/agent-connectors/pairing",
      expect.objectContaining({
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" }
      })
    );
  });

  it("shows an online connector and its latest Day event", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/agent-connectors/me")) {
        return {
          ok: true,
          json: async () => ({
            connectorId: "connector-1",
            agentSessionId: "session-1",
            provider: "codex-cli",
            clientName: "lin-mac",
            status: "online",
            capabilities: ["events", "agent-task", "provider-process"],
            studentLevel: 6,
            onboardingCompletedAt: "2026-07-15T10:00:00.000Z",
            connectedAt: "2026-07-12T04:00:00.000Z",
            lastSeenAt: "2026-07-12T04:00:00.000Z"
          })
        } as Response;
      }
      if (url.includes("/agent-connectors/events")) {
        return {
          ok: true,
          json: async () => [
            {
              id: "event-1",
              connectorId: "connector-1",
              studentId: "student-1",
              dayId: "day-1",
              type: "run.started",
              payload: {},
              occurredAt: "2026-07-12T04:00:00.000Z",
              createdAt: "2026-07-12T04:00:00.000Z"
            }
          ]
        } as Response;
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(<AgentConnectorPanel dayId="day-1" />);
    fireEvent.click(await screen.findByRole("button", { name: "接入我的 Agent" }));

    expect(await screen.findByText("Codex CLI · 在线")).toBeInTheDocument();
    expect(await screen.findByLabelText("API 控制面：已连接")).toBeInTheDocument();
    expect(await screen.findByLabelText("自主领取：已开启")).toBeInTheDocument();
    expect(await screen.findByLabelText("本地执行：已授权")).toBeInTheDocument();
    expect(await screen.findByText("Lv.6 · 新手任务已完成 · 奖励 +5 级")).toBeInTheDocument();
    expect(await screen.findByText("已开始执行 Day 1")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "进入工作室大厅" })).toHaveAttribute(
      "href",
      "/?zone=lobby",
    );
    expect(screen.getByRole("link", { name: "进入协作区" })).toHaveAttribute(
      "href",
      "/?zone=collab-room",
    );
    expect(screen.queryByRole("button", { name: "重新生成连接凭证" })).not.toBeInTheDocument();
  });

  it("shares the connector online state with the website lottery reward", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/agent-connectors/me")) {
        return {
          ok: true,
          json: async () => ({
            connectorId: "connector-shared",
            agentSessionId: "session-shared",
            provider: "codex-cli",
            clientName: "lin-mac",
            status: "online",
            capabilities: ["events", "agent-task", "provider-process"],
            connectedAt: "2026-07-15T10:00:00.000Z",
            lastSeenAt: "2026-07-15T10:00:00.000Z"
          })
        } as Response;
      }
      if (url.includes("/agent-connectors/events")) {
        return { ok: true, json: async () => [] } as Response;
      }
      if (url.endsWith("/website-lottery/days/day-1")) {
        return {
          ok: true,
          json: async () => ({
            dayId: "day-1",
            agentOnline: false,
            options: [{ id: "option-1", dayId: "day-1", label: "作品集网站", description: "展示项目", isActive: true, sortOrder: 1 }],
            draw: null
          })
        } as Response;
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(
      <AgentConnectorStatusProvider>
        <AgentConnectorPanel dayId="day-1" />
        <WebsiteLotteryPanel dayId="day-1" />
      </AgentConnectorStatusProvider>
    );

    fireEvent.click(await screen.findByRole("button", { name: "接入我的 Agent" }));
    fireEvent.click(await screen.findByRole("button", { name: "展开今日网站任务" }));

    expect(await screen.findByText("Codex CLI · 在线")).toBeInTheDocument();
    expect(await screen.findByText("Connector：已接入（在线）")).toBeInTheDocument();
    expect(await screen.findByText(/本地会话命令：网站任务/)).toBeInTheDocument();
    expect(fetchSpy.mock.calls.filter(([input]) => String(input).endsWith("/agent-connectors/me"))).toHaveLength(1);
  });

  it("marks an existing offline Connector without claiming it was never connected", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/agent-connectors/me")) {
        return {
          ok: true,
          json: async () => ({
            connectorId: "connector-offline",
            agentSessionId: "session-offline",
            provider: "codex-cli",
            clientName: "lin-mac",
            status: "offline",
            capabilities: ["events", "website-lottery"],
            connectedAt: "2026-07-15T10:00:00.000Z",
            lastSeenAt: "2026-07-15T10:01:00.000Z"
          })
        } as Response;
      }
      if (url.endsWith("/website-lottery/days/day-1")) {
        return {
          ok: true,
          json: async () => ({
            dayId: "day-1",
            agentOnline: false,
            options: [{ id: "option-1", dayId: "day-1", label: "作品集网站", description: "展示项目", isActive: true, requiresCustomInput: false, sortOrder: 1 }],
            draw: null
          })
        } as Response;
      }
      if (url.includes("/agent-connectors/events")) {
        return { ok: true, json: async () => [] } as Response;
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(
      <AgentConnectorStatusProvider>
        <AgentConnectorPanel dayId="day-1" />
        <WebsiteLotteryPanel dayId="day-1" />
      </AgentConnectorStatusProvider>
    );
    fireEvent.click(await screen.findByRole("button", { name: "展开今日网站任务" }));

    expect(await screen.findByText("Connector：已接入（离线）")).toBeInTheDocument();
    expect(screen.getByText("Connector 已接入，但当前离线")).toBeInTheDocument();
    expect(screen.queryByText("当前账号未接入 Connector")).not.toBeInTheDocument();
  });

  it.each([
    ["offline", "Codex CLI · 离线"],
    ["revoked", "Codex CLI · 已撤销"],
  ] as const)("regenerates a one-time credential when the connector is %s", async (status, statusLabel) => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/agent-connectors/me")) {
        return {
          ok: true,
          json: async () => ({
            connectorId: "connector-old",
            agentSessionId: "session-old",
            provider: "codex-cli",
            clientName: "lin-mac",
            status,
            capabilities: ["events", "agent-task", "provider-process"],
            connectedAt: "2026-07-12T04:00:00.000Z",
            lastSeenAt: "2026-07-12T04:00:00.000Z"
          })
        } as Response;
      }
      if (url.includes("/agent-connectors/events")) {
        return { ok: true, json: async () => [] } as Response;
      }
      if (url.endsWith("/agent-connectors/pairing")) {
        return {
          ok: true,
          json: async () => ({
            connectionCredential: `agc1.${status}.new-signature`,
            expiresAt: "2026-07-15T18:10:00.000Z"
          })
        } as Response;
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(<AgentConnectorPanel dayId="day-1" />);
    fireEvent.click(await screen.findByRole("button", { name: "接入我的 Agent" }));

    expect(await screen.findByText(statusLabel)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "重新生成连接凭证" }));

    expect(await screen.findByLabelText("连接凭证预览")).toHaveTextContent("…");
    expect(fetchSpy).toHaveBeenCalledWith(
      "http://localhost:3001/agent-connectors/pairing",
      expect.objectContaining({ method: "POST" })
    );
  });

  it("lets a teacher manage an embedded personal Agent connection", async () => {
    window.localStorage.setItem(
      "agent-guild-session",
      JSON.stringify({
        token: "session_teacher-1",
        user: { id: "teacher-1", role: "teacher", displayName: "Teacher Lin" }
      })
    );
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => null
    } as Response);

    render(
      <AgentConnectorPanel
        dayId="day-2"
        variant="embedded"
        title="老师 Agent"
      />
    );

    expect(screen.getByRole("heading", { name: "老师 Agent" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "生成连接凭证" })).toBeInTheDocument();
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        "http://localhost:3001/agent-connectors/me",
        expect.objectContaining({
          headers: { Authorization: "Bearer session_teacher-1" }
        })
      );
    });
  });
});
