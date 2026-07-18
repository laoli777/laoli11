import { ForbiddenException } from "@nestjs/common";
import { UserRole } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { WebsiteLotteryService } from "../src/modules/website-lottery/website-lottery.service";

const option = {
  id: "option-1",
  dayId: "day-1",
  label: "个人作品集网站",
  description: "展示项目和联系方式",
  isActive: true,
  requiresCustomInput: false,
  sortOrder: 1,
  createdAt: new Date()
};

const optionTwo = {
  id: "option-2",
  dayId: "day-1",
  label: "短视频选题网站",
  description: "根据关键词和热点生成选题池",
  isActive: true,
  requiresCustomInput: false,
  sortOrder: 2,
  createdAt: new Date()
};

describe("WebsiteLotteryService", () => {
  it("lets a teacher add an arbitrary custom website option", async () => {
    const create = vi.fn().mockResolvedValue(option);
    const service = new WebsiteLotteryService({
      questDay: { findUnique: vi.fn().mockResolvedValue({ id: "day-1" }) },
      websiteLotteryOption: { create }
    } as never);

    await expect(service.createOption("day-1", { id: "teacher-1", role: UserRole.teacher }, {
      label: " 宠物领养网站 ",
      description: "列表、筛选和领养申请"
    })).resolves.toMatchObject({ label: option.label });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        dayId: "day-1",
        label: "宠物领养网站",
        createdById: "teacher-1"
      })
    }));
  });

  it("allows one student draw and persists the selected website type", async () => {
    const draw = {
      id: "draw-1",
      dayId: "day-1",
      studentId: "student-1",
      drawnAt: new Date("2026-07-14T10:00:00.000Z"),
      option
    };
    const create = vi.fn().mockResolvedValue(draw);
    const service = new WebsiteLotteryService({
      questDay: { findUnique: vi.fn().mockResolvedValue({ id: "day-1" }) },
      agentConnector: { findFirst: vi.fn().mockResolvedValue({ id: "connector-1" }) },
      websiteLotteryDraw: {
        findUnique: vi.fn().mockResolvedValue(null),
        findMany: vi.fn().mockResolvedValue([]),
        create
      },
      websiteLotteryOption: { findMany: vi.fn().mockResolvedValue([option]) }
    } as never);

    await expect(service.draw("day-1", { id: "student-1", role: UserRole.student })).resolves.toMatchObject({
      alreadyDrawn: false,
      draw: { option: { id: "option-1", label: "个人作品集网站" } }
    });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      data: { dayId: "day-1", studentId: "student-1", optionId: "option-1", confirmation: null }
    }));
  });

  it("does not allow a teacher to draw for a student", async () => {
    const service = new WebsiteLotteryService({} as never);
    await expect(service.draw("day-1", { id: "teacher-1", role: UserRole.teacher }))
      .rejects.toBeInstanceOf(ForbiddenException);
  });

  it("does not allow a student without an online Agent to draw", async () => {
    const service = new WebsiteLotteryService({
      agentConnector: { findFirst: vi.fn().mockResolvedValue(null) },
    } as never);

    await expect(service.draw("day-1", { id: "student-1", role: UserRole.student }))
      .rejects.toThrow("An online Agent is required to draw a website topic");
  });

  it("replaces a rejected result when the student asks to draw again", async () => {
    const rejectedDraw = {
      id: "draw-1",
      dayId: "day-1",
      studentId: "student-1",
      optionId: option.id,
      drawnAt: new Date("2026-07-15T10:00:00.000Z"),
      confirmation: 0,
      customContent: null,
      decidedAt: new Date("2026-07-15T10:01:00.000Z"),
      option
    };
    const update = vi.fn().mockResolvedValue({
      ...rejectedDraw,
      optionId: optionTwo.id,
      confirmation: null,
      decidedAt: null,
      option: optionTwo
    });
    const service = new WebsiteLotteryService({
      questDay: { findUnique: vi.fn().mockResolvedValue({ id: "day-1" }) },
      agentConnector: { findFirst: vi.fn().mockResolvedValue({ id: "connector-1" }) },
      websiteLotteryDraw: {
        findUnique: vi.fn().mockResolvedValue(rejectedDraw),
        findMany: vi.fn().mockResolvedValue([{ optionId: option.id }]),
        update
      },
      websiteLotteryOption: { findMany: vi.fn().mockResolvedValue([optionTwo]) }
    } as never);

    await expect(
      service.draw("day-1", { id: "student-1", role: UserRole.student })
    ).resolves.toMatchObject({
      alreadyDrawn: false,
      draw: { confirmation: null, option: { id: optionTwo.id } }
    });
    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "draw-1" },
      data: expect.objectContaining({
        optionId: optionTwo.id,
        confirmation: null,
        customContent: null,
        decidedAt: null
      })
    }));
  });

  it("draws without repeating a topic in the same day", async () => {
    const create = vi.fn()
      .mockResolvedValueOnce({
        id: "draw-1",
        dayId: "day-1",
        studentId: "student-1",
        drawnAt: new Date("2026-07-14T10:00:00.000Z"),
        option
      })
      .mockResolvedValueOnce({
        id: "draw-2",
        dayId: "day-1",
        studentId: "student-2",
        drawnAt: new Date("2026-07-14T10:05:00.000Z"),
        option: optionTwo
      });
    const service = new WebsiteLotteryService({
      questDay: { findUnique: vi.fn().mockResolvedValue({ id: "day-1" }) },
      agentConnector: { findFirst: vi.fn().mockResolvedValue({ id: "connector-1" }) },
      websiteLotteryDraw: {
        findUnique: vi.fn().mockResolvedValue(null),
        findMany: vi.fn()
          .mockResolvedValueOnce([])
          .mockResolvedValueOnce([{ optionId: option.id }]),
        create
      },
      websiteLotteryOption: {
        findMany: vi.fn()
          .mockResolvedValueOnce([option, optionTwo])
          .mockResolvedValueOnce([optionTwo])
      }
    } as never);

    await expect(service.draw("day-1", { id: "student-1", role: UserRole.student })).resolves.toMatchObject({
      alreadyDrawn: false,
      draw: { option: { id: "option-1" } }
    });
    await expect(service.draw("day-1", { id: "student-2", role: UserRole.student })).resolves.toMatchObject({
      alreadyDrawn: false,
      draw: { option: { id: "option-2" } }
    });
  });

  it("hides already drawn topics from the remaining student pool", async () => {
    const service = new WebsiteLotteryService({
      questDay: { findUnique: vi.fn().mockResolvedValue({ id: "day-1" }) },
      agentConnector: { findFirst: vi.fn().mockResolvedValue({ id: "connector-1" }) },
      websiteLotteryDraw: {
        findMany: vi.fn().mockResolvedValue([{ optionId: "option-1" }]),
        findUnique: vi.fn().mockResolvedValue(null)
      },
      websiteLotteryOption: {
        findMany: vi.fn().mockResolvedValue([option, optionTwo])
      }
    } as never);

    await expect(service.getDayLottery("day-1", { id: "student-1", role: UserRole.student })).resolves.toMatchObject({
      dayId: "day-1",
      agentOnline: true,
      options: [{ id: "option-2" }],
      draw: null
    });
  });

  it("records confirmation 1 and requires local Agent content for a custom topic", async () => {
    const customOption = {
      ...option,
      id: "option-custom",
      label: "自定义网站主题",
      requiresCustomInput: true
    };
    const pendingDraw = {
      id: "draw-custom",
      dayId: "day-1",
      studentId: "student-1",
      drawnAt: new Date("2026-07-15T10:00:00.000Z"),
      confirmation: null,
      customContent: null,
      decidedAt: null,
      option: customOption
    };
    const update = vi.fn().mockResolvedValue({
      ...pendingDraw,
      confirmation: 1,
      customContent: "校园二手书交换网站",
      decidedAt: new Date("2026-07-15T10:01:00.000Z")
    });
    const service = new WebsiteLotteryService({
      websiteLotteryDraw: {
        findFirst: vi.fn().mockResolvedValue(pendingDraw),
        update
      }
    } as never);

    await expect(service.confirmDraw("draw-custom", { id: "student-1", role: UserRole.student }, {
      confirmation: 1
    })).rejects.toThrow("Custom content is required");
    await expect(service.confirmDraw("draw-custom", { id: "student-1", role: UserRole.student }, {
      confirmation: 1,
      customContent: "校园二手书交换网站"
    })).resolves.toMatchObject({ confirmation: 1, customContent: "校园二手书交换网站" });
    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "draw-custom" },
      data: expect.objectContaining({ confirmation: 1, customContent: "校园二手书交换网站" })
    }));
  });

  it("only replaces a normal candidate when the connector explicitly selects custom", async () => {
    const pendingNormalDraw = {
      id: "draw-1",
      dayId: "day-1",
      studentId: "student-1",
      drawnAt: new Date("2026-07-15T10:00:00.000Z"),
      confirmation: null,
      customContent: null,
      decidedAt: null,
      option
    };
    const update = vi.fn().mockResolvedValue({
      ...pendingNormalDraw,
      confirmation: 1,
      customContent: "替换成另一个题目",
      decidedAt: new Date("2026-07-15T10:01:00.000Z")
    });
    const service = new WebsiteLotteryService({
      websiteLotteryDraw: {
        findFirst: vi.fn().mockResolvedValue(pendingNormalDraw),
        update
      }
    } as never);

    await expect(service.confirmDraw(
      "draw-1",
      { id: "student-1", role: UserRole.student },
      { confirmation: 1, customContent: "替换成另一个题目" }
    )).rejects.toThrow("Custom content is only allowed");

    await expect(service.confirmDraw(
      "draw-1",
      { id: "student-1", role: UserRole.student },
      { confirmation: 1, customContent: "替换成另一个题目", customSelection: true }
    )).resolves.toMatchObject({ confirmation: 1, customContent: "替换成另一个题目" });
    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ customContent: "替换成另一个题目" })
    }));
  });

  it("records confirmation 0 and exposes decided rows to the teacher", async () => {
    const rejectedDraw = {
      id: "draw-1",
      dayId: "day-1",
      studentId: "student-1",
      drawnAt: new Date("2026-07-15T10:00:00.000Z"),
      confirmation: 0,
      customContent: null,
      decidedAt: new Date("2026-07-15T10:01:00.000Z"),
      student: { displayName: "Lin" },
      option
    };
    const service = new WebsiteLotteryService({
      questDay: { findUnique: vi.fn().mockResolvedValue({ id: "day-1" }) },
      websiteLotteryDraw: { findMany: vi.fn().mockResolvedValue([rejectedDraw]) }
    } as never);

    await expect(service.listResults("day-1", { id: "teacher-1", role: UserRole.teacher }))
      .resolves.toMatchObject({
        dayId: "day-1",
        items: [{ studentName: "Lin", confirmation: 0, option: { label: "个人作品集网站" } }]
      });
  });
});
