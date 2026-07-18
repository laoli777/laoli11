import { describe, expect, it } from "vitest";
import {
  websiteLotteryConfirmInputSchema,
  websiteLotteryDrawSchema,
  websiteLotteryTeacherResultSchema
} from "./website-lottery.js";

describe("website lottery contracts", () => {
  it("accepts an explicit custom selection with uploaded content", () => {
    expect(websiteLotteryConfirmInputSchema.parse({
      confirmation: 1,
      customSelection: true,
      customContent: "校园失物招领网站"
    })).toEqual({
      confirmation: 1,
      customSelection: true,
      customContent: "校园失物招领网站"
    });
  });

  it("keeps the Agent confirmation and custom content in the draw contract", () => {
    const draw = websiteLotteryDrawSchema.parse({
      id: "draw-1",
      dayId: "day-1",
      studentId: "student-1",
      drawnAt: "2026-07-15T10:00:00.000Z",
      confirmation: 1,
      customContent: "校园二手书交换网站",
      decidedAt: "2026-07-15T10:01:00.000Z",
      option: {
        id: "option-custom",
        dayId: "day-1",
        label: "自定义网站主题",
        description: "由本地 Agent 提交主题",
        isActive: true,
        requiresCustomInput: true,
        sortOrder: 4
      }
    });

    expect(draw.confirmation).toBe(1);
    expect(draw.option.requiresCustomInput).toBe(true);
    expect(draw.customContent).toBe("校园二手书交换网站");
  });

  it("exposes a teacher result row after the student decides", () => {
    expect(websiteLotteryTeacherResultSchema.parse({
      drawId: "draw-1",
      dayId: "day-1",
      studentId: "student-1",
      studentName: "Lin",
      confirmation: 0,
      customContent: null,
      decidedAt: "2026-07-15T10:01:00.000Z",
      option: {
        id: "option-1",
        dayId: "day-1",
        label: "个人作品集网站",
        description: "展示项目",
        isActive: true,
        requiresCustomInput: false,
        sortOrder: 1
      }
    })).toMatchObject({ studentName: "Lin", confirmation: 0 });
  });
});
