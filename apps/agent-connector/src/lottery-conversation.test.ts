import { describe, expect, it, vi } from "vitest";
import { WebsiteLotteryConversation } from "./lottery-conversation.js";

function draw(requiresCustomInput = false) {
  return {
    alreadyDrawn: false,
    draw: {
      id: "draw-1",
      dayId: "day-1",
      studentId: "student-1",
      drawnAt: "2026-07-15T10:00:00.000Z",
      confirmation: null,
      customContent: null,
      decidedAt: null,
      option: {
        id: requiresCustomInput ? "option-custom" : "option-1",
        dayId: "day-1",
        label: requiresCustomInput ? "自定义网站主题" : "个人作品集网站",
        description: "完成对应网站",
        isActive: true,
        requiresCustomInput,
        sortOrder: 1
      }
    }
  };
}

describe("WebsiteLotteryConversation", () => {
  it("shows server-provided download and submission guidance", async () => {
    const messages: string[] = [];
    const conversation = new WebsiteLotteryConversation({
      dayId: "day-1",
      client: {
        drawWebsiteLottery: vi.fn(),
        confirmWebsiteLottery: vi.fn()
      },
      bootstrap: {
        version: 1,
        apiBaseUrl: "http://192.168.3.200:3001",
        connectorDownloadUrl: "http://192.168.3.200:3001/agent-connectors/download",
        defaultDayId: "day-1",
        installSteps: ["download bundle", "install dependencies", "start connector"],
        interactions: [
          { key: "download", command: "更新连接器", description: "下载最新版。", channel: "connector", endpoint: "/agent-connectors/download" },
          { key: "lottery", command: "网站任务", description: "默认 day-1 抽取网站任务。", channel: "connector", endpoint: "/agent-connectors/website-lottery/draw" },
          { key: "submission", command: "交作业", description: "回到学生 Web 确认提交。", channel: "web", endpoint: "/submissions/from-agent-task" }
        ]
      },
      write: (message) => messages.push(message)
    });

    await conversation.handle("帮助");
    await conversation.handle("下载连接器");
    await conversation.handle("交作业");

    expect(messages.join("\n")).toContain("默认 day-1 抽取网站任务");
    expect(messages.join("\n")).toContain("/agent-connectors/download");
    expect(messages.join("\n")).toContain("1. download bundle");
    expect(messages.join("\n")).toContain("3. start connector");
    expect(messages.join("\n")).toContain("回到学生 Web 确认提交");
  });

  it("asks for 1 or 0 and confirms a normal result", async () => {
    const confirmWebsiteLottery = vi.fn().mockResolvedValue({ ...draw().draw, confirmation: 1 });
    const messages: string[] = [];
    const conversation = new WebsiteLotteryConversation({
      dayId: "day-1",
      client: {
        drawWebsiteLottery: vi.fn().mockResolvedValue(draw()),
        confirmWebsiteLottery
      },
      write: (message) => messages.push(message)
    });

    await conversation.handle("网站任务");
    await conversation.handle("1");

    expect(confirmWebsiteLottery).toHaveBeenCalledWith("draw-1", 1, undefined);
    expect(messages.join("\n")).toContain("个人作品集网站");
    expect(messages.join("\n")).toContain("OK");
  });

  it.each(["抽奖", "抽取任务", "任务抽取", "抽网站", "帮我抽网站"])(
    "treats %s as drawing a website task",
    async (command) => {
      const drawWebsiteLottery = vi.fn().mockResolvedValue(draw());
      const conversation = new WebsiteLotteryConversation({
        dayId: "day-1",
        client: {
          drawWebsiteLottery,
          confirmWebsiteLottery: vi.fn()
        },
        write: vi.fn()
      });

      await conversation.handle(command);

      expect(drawWebsiteLottery).toHaveBeenCalledWith("day-1");
    }
  );

  it("uploads local custom content before confirmation 1", async () => {
    const confirmWebsiteLottery = vi.fn().mockResolvedValue({
      ...draw(true).draw,
      confirmation: 1,
      customContent: "校园二手书交换网站"
    });
    const conversation = new WebsiteLotteryConversation({
      dayId: "day-1",
      client: {
        drawWebsiteLottery: vi.fn().mockResolvedValue(draw(true)),
        confirmWebsiteLottery
      },
      write: vi.fn()
    });

    await conversation.handle("抽取任务");
    await conversation.handle("自定义：校园二手书交换网站");
    await conversation.handle("1");

    expect(confirmWebsiteLottery).toHaveBeenCalledWith(
      "draw-1",
      1,
      "校园二手书交换网站"
    );
  });

  it("lets a student enter 2 and upload a custom website instead of the candidate", async () => {
    const confirmWebsiteLottery = vi.fn().mockResolvedValue({
      ...draw().draw,
      confirmation: 1,
      customContent: "校园失物招领网站"
    });
    const messages: string[] = [];
    const conversation = new WebsiteLotteryConversation({
      dayId: "day-1",
      client: {
        drawWebsiteLottery: vi.fn().mockResolvedValue(draw()),
        confirmWebsiteLottery
      },
      write: (message) => messages.push(message)
    });

    await conversation.handle("网站任务");
    await conversation.handle("2");
    await conversation.handle("校园失物招领网站");
    await conversation.handle("1");

    expect(confirmWebsiteLottery).toHaveBeenCalledWith(
      "draw-1",
      1,
      "校园失物招领网站",
      true
    );
    expect(messages.join("\n")).toContain("输入 2 改为自定义网站");
    expect(messages.join("\n")).toContain("已选择 2：自定义");
  });

  it("prompts for another draw after confirmation 0", async () => {
    const confirmWebsiteLottery = vi.fn().mockResolvedValue({ ...draw().draw, confirmation: 0 });
    const drawWebsiteLottery = vi
      .fn()
      .mockResolvedValueOnce(draw())
      .mockResolvedValueOnce({
        ...draw(),
        draw: {
          ...draw().draw,
          option: { ...draw().draw.option, id: "option-2", label: "校园活动网站" }
        }
      });
    const messages: string[] = [];
    const conversation = new WebsiteLotteryConversation({
      dayId: "day-1",
      client: {
        drawWebsiteLottery,
        confirmWebsiteLottery
      },
      write: (message) => messages.push(message)
    });

    await conversation.handle("抽奖");
    await conversation.handle("0");
    await conversation.handle("网站任务");

    expect(confirmWebsiteLottery).toHaveBeenCalledWith("draw-1", 0, undefined);
    expect(drawWebsiteLottery).toHaveBeenCalledTimes(2);
    expect(messages.join("\n")).toContain("再次输入“网站任务”");
    expect(messages.join("\n")).toContain("校园活动网站");
  });
});
