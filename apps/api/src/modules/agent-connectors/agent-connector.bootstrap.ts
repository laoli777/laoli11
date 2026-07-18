import type { AgentConnectorBootstrap } from "contracts";

export function buildAgentConnectorBootstrap(
  serverUrl: string,
  defaultDayId = "day-1"
): AgentConnectorBootstrap {
  const apiBaseUrl = serverUrl.replace(/\/+$/, "");
  const connectorDownloadUrl = `${apiBaseUrl}/agent-connectors/download`;
  return {
    version: 1,
    apiBaseUrl,
    connectorDownloadUrl,
    defaultDayId,
    installSteps: [
      `curl -fL '${connectorDownloadUrl}' -o agent-guild-connector.tar.gz`,
      "mkdir -p agent-guild-connector && tar -xzf agent-guild-connector.tar.gz -C agent-guild-connector",
      "cd agent-guild-connector && AGENT_GUILD_CONNECTION_CREDENTIAL='<页面刚生成的新凭证>' node dist/cli.js"
    ],
    interactions: [
      {
        key: "help",
        command: "帮助",
        description: "显示服务端下发的下载、网站任务抽取、确认和交作业说明。",
        channel: "connector",
        endpoint: null
      },
      {
        key: "download",
        command: "更新连接器",
        description: `下载最新便携版 Connector：${connectorDownloadUrl}`,
        channel: "connector",
        endpoint: "/agent-connectors/download"
      },
      {
        key: "lottery",
        command: "网站任务",
        description: `“网站任务、抽奖、任务抽取、抽网站”含义相同，都会从服务端任务池抽取网站任务候选；默认参数为 dayId=${defaultDayId}。`,
        channel: "connector",
        endpoint: "/agent-connectors/website-lottery/draw"
      },
      {
        key: "lottery-confirm",
        command: "1 / 2 / 0",
        description: "输入 1 确认网站任务；输入 2 选择自定义并继续输入具体内容；输入 0 拒绝当前任务，再次输入“网站任务”即可重抽。",
        channel: "connector",
        endpoint: "/agent-connectors/website-lottery/draws/:drawId/confirm"
      },
      {
        key: "submission",
        command: "交作业",
        description: "Connector 回传真实任务证据后，学生必须在 Web 页面确认提交；Agent 不能绕过学生确认。",
        channel: "web",
        endpoint: "/submissions/from-agent-task"
      }
    ]
  };
}
