import { describe, expect, it } from "vitest";
import {
  agentConnectorBootstrapSchema,
  agentPairingResponseSchema,
  connectAgentResponseSchema
} from "./agent-connector.js";

const bootstrap = {
  version: 1 as const,
  apiBaseUrl: "http://192.168.3.200:3001",
  connectorDownloadUrl: "http://192.168.3.200:3001/agent-connectors/download",
  defaultDayId: "day-1",
  installSteps: ["下载并解压 Connector", "运行 pnpm install --prod"],
  interactions: [
    {
      key: "lottery" as const,
      command: "网站任务",
      description: "使用默认 Day 从服务端奖池抽取候选。",
      channel: "connector" as const,
      endpoint: "/agent-connectors/website-lottery/draw"
    },
    {
      key: "submission" as const,
      command: "交作业",
      description: "任务完成后由学生在 Web 确认提交。",
      channel: "web" as const,
      endpoint: "/submissions/from-agent-task"
    }
  ]
};

describe("Agent Connector bootstrap contract", () => {
  it("locks the server-provided download and interaction manifest", () => {
    expect(agentConnectorBootstrapSchema.parse(bootstrap)).toEqual(bootstrap);
    expect(agentPairingResponseSchema.parse({
      connectionCredential: `agc1.${"x".repeat(50)}`,
      expiresAt: "2026-07-15T12:00:00.000Z",
      bootstrap
    }).bootstrap.defaultDayId).toBe("day-1");
  });

  it("includes the same bootstrap in a successful connection handshake", () => {
    const parsed = connectAgentResponseSchema.parse({
      connectorId: "550e8400-e29b-41d4-a716-446655440000",
      agentSessionId: "550e8400-e29b-41d4-a716-446655440001",
      connectorToken: `connector_${"s".repeat(40)}`,
      provider: "codex-cli",
      clientName: "student-mac",
      status: "online",
      capabilities: ["agent-task", "website-lottery", "submission-guidance"],
      roleKey: "qa",
      visualRole: "files",
      studentLevel: 6,
      onboardingCompletedAt: "2026-07-15T12:00:00.000Z",
      onboardingReward: {
        taskKey: "connect-agent",
        title: "接入我的 Agent",
        grantedNow: true,
        levelDelta: 5,
        levelBefore: 1,
        levelAfter: 6,
        completedAt: "2026-07-15T12:00:00.000Z"
      },
      connectedAt: "2026-07-15T12:00:00.000Z",
      lastSeenAt: "2026-07-15T12:00:00.000Z",
      bootstrap
    });
    expect(parsed.bootstrap.interactions).toHaveLength(2);
    expect(parsed.onboardingReward).toMatchObject({
      grantedNow: true,
      levelDelta: 5,
      levelAfter: 6
    });
  });
});
