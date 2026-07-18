import type { AgentConnectorBootstrap, WebsiteLotteryDraw } from "contracts";
import type { AgentConnectorClient } from "./client.js";

type LotteryClient = Pick<
  AgentConnectorClient,
  "drawWebsiteLottery" | "confirmWebsiteLottery"
>;

const WEBSITE_LOTTERY_COMMANDS = ["网站任务", "抽奖", "抽取任务", "任务抽取", "抽网站"];

export type WebsiteLotteryConversationOptions = {
  dayId: string;
  client: LotteryClient;
  bootstrap?: AgentConnectorBootstrap;
  write?: (message: string) => void;
};

export class WebsiteLotteryConversation {
  private readonly dayId: string;
  private readonly client: LotteryClient;
  private readonly bootstrap?: AgentConnectorBootstrap;
  private readonly write: (message: string) => void;
  private pendingDraw: WebsiteLotteryDraw | null = null;
  private customContent: string | undefined;
  private customSelection = false;

  constructor(options: WebsiteLotteryConversationOptions) {
    this.dayId = options.dayId;
    this.client = options.client;
    this.bootstrap = options.bootstrap;
    this.write = options.write ?? ((message) => console.log(message));
  }

  async handle(rawInput: string) {
    const input = rawInput.trim();
    if (!input) return;

    if (input === "帮助" || input.toLowerCase() === "help") {
      this.write(this.bootstrap
        ? formatBootstrapHelp(this.bootstrap)
        : "可用命令：网站任务（也可输入：抽奖、任务抽取、抽网站）、1 确认、2 自定义、0 不确认。交作业需要回到学生 Web 页面确认提交。");
      return;
    }
    if (input.includes("更新连接器") || input.includes("下载连接器")) {
      this.write(this.bootstrap
        ? `最新 Connector 下载地址：${this.bootstrap.connectorDownloadUrl}`
        : "当前服务端没有下发 Connector 下载地址，请重新生成连接凭证。");
      return;
    }
    if (input.includes("交作业") || input.includes("提交作业")) {
      const submission = this.bootstrap?.interactions.find((item) => item.key === "submission");
      this.write(submission?.description
        ?? "任务完成后请回到学生 Web 页面确认提交，Agent 不能绕过学生确认。即将提交的内容必须来自真实 Connector 任务证据。");
      return;
    }

    if (!this.pendingDraw) {
      if (!isWebsiteLotteryCommand(input)) {
        this.write("输入“网站任务 / 抽奖 / 任务抽取 / 抽网站”开始；拿到候选后输入 1 确认、2 自定义、0 不确认。");
        return;
      }
      await this.startDraw();
      return;
    }

    if (input === "0") {
      await this.decide(0);
      return;
    }

    if (input === "2" && !this.customContent) {
      this.customSelection = true;
      this.write("已选择 2：自定义。请输入具体网站内容，记录后再输入 1 确认；输入 0 不确认。");
      return;
    }

    if ((this.pendingDraw.option.requiresCustomInput || this.customSelection) && !this.customContent) {
      if (input === "1") {
        this.write("这个候选需要自定义内容，请先输入内容，再输入 1 确认。");
        return;
      }
      const customContent = input.replace(/^自定义\s*[:：]?\s*/, "").trim();
      if (!customContent) {
        this.write("自定义内容不能为空，请重新输入。");
        return;
      }
      this.customContent = customContent;
      this.write(`已记录自定义内容：${customContent}\n输入 1 确认，输入 0 不确认。`);
      return;
    }

    if (input === "1") {
      await this.decide(1);
      return;
    }

    this.write("请输入 1 确认，或输入 0 不确认。");
  }

  private async startDraw() {
    const result = await this.client.drawWebsiteLottery(this.dayId);
    const draw = result.draw;
    if (draw.confirmation === 1) {
      this.write(`本日已经确认：${displayResult(draw)}。`);
      return;
    }
    if (draw.confirmation === 0) {
      this.write(`上一网站任务已选择 0：${draw.option.label}。请再次输入“网站任务”重新抽取。`);
      return;
    }

    this.pendingDraw = draw;
    this.customContent = undefined;
    this.customSelection = false;
    this.write(`网站任务候选：${draw.option.label}\n${draw.option.description || "请按课堂要求完成。"}`);
    this.write(
      draw.option.requiresCustomInput
        ? "这是自定义候选，请输入具体内容；记录后再输入 1 确认，或直接输入 0 不确认。"
        : "输入 1 确认当前候选，输入 2 改为自定义网站，输入 0 不确认。"
    );
  }

  private async decide(confirmation: 0 | 1) {
    const draw = this.pendingDraw;
    if (!draw) return;
    const decided = confirmation === 1 && this.customSelection
      ? await this.client.confirmWebsiteLottery(draw.id, confirmation, this.customContent, true)
      : await this.client.confirmWebsiteLottery(
          draw.id,
          confirmation,
          confirmation === 1 ? this.customContent : undefined
        );
    this.pendingDraw = null;
    this.customContent = undefined;
    this.customSelection = false;
    this.write(
      confirmation === 1
        ? `OK，已确认：${displayResult(decided)}。老师端结果列表已更新。`
        : `已记录 0：不确认 ${draw.option.label}。需要重抽请再次输入“网站任务”。`
    );
  }
}

function displayResult(draw: WebsiteLotteryDraw) {
  return draw.customContent || draw.option.label;
}

function isWebsiteLotteryCommand(input: string) {
  return input.toLowerCase() === "lottery"
    || WEBSITE_LOTTERY_COMMANDS.some((command) => input.includes(command));
}

export function formatBootstrapHelp(bootstrap: AgentConnectorBootstrap) {
  return [
    `Agent Guild 交互清单（默认 ${bootstrap.defaultDayId}）`,
    `Connector 下载地址：${bootstrap.connectorDownloadUrl}`,
    "跨机器安装与启动：",
    ...bootstrap.installSteps.map((step, index) => `${index + 1}. ${step}`),
    "连接后可用交互：",
    ...bootstrap.interactions.map((item) => `- ${item.command}：${item.description}`)
  ].join("\n");
}
