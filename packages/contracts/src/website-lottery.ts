import { z } from "zod";

export const websiteLotteryOptionSchema = z.object({
  id: z.string().min(1),
  dayId: z.string().min(1),
  label: z.string().min(1).max(80),
  description: z.string().max(300),
  isActive: z.boolean(),
  requiresCustomInput: z.boolean().default(false),
  sortOrder: z.number().int().min(0)
});

export const websiteLotteryConfirmationSchema = z.union([z.literal(0), z.literal(1)]);

export const websiteLotteryDrawSchema = z.object({
  id: z.string().min(1),
  dayId: z.string().min(1),
  studentId: z.string().min(1),
  drawnAt: z.string().datetime(),
  confirmation: websiteLotteryConfirmationSchema.nullable(),
  customContent: z.string().max(500).nullable(),
  decidedAt: z.string().datetime().nullable(),
  option: websiteLotteryOptionSchema
});

export const websiteLotteryPayloadSchema = z.object({
  dayId: z.string().min(1),
  agentOnline: z.boolean().default(false),
  options: z.array(websiteLotteryOptionSchema),
  draw: websiteLotteryDrawSchema.nullable()
});

export const websiteLotteryOptionInputSchema = z.object({
  label: z.string().min(1).max(80),
  description: z.string().max(300).optional(),
  isActive: z.boolean().optional(),
  requiresCustomInput: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(10000).optional()
});

export const websiteLotteryConfirmInputSchema = z.object({
  confirmation: websiteLotteryConfirmationSchema,
  customContent: z.string().trim().min(1).max(500).optional(),
  customSelection: z.boolean().optional()
});

export const websiteLotteryTeacherResultSchema = z.object({
  drawId: z.string().min(1),
  dayId: z.string().min(1),
  studentId: z.string().min(1),
  studentName: z.string().min(1),
  confirmation: websiteLotteryConfirmationSchema,
  customContent: z.string().max(500).nullable(),
  decidedAt: z.string().datetime(),
  option: websiteLotteryOptionSchema
});

export const websiteLotteryTeacherResultsSchema = z.object({
  dayId: z.string().min(1),
  items: z.array(websiteLotteryTeacherResultSchema)
});

export type WebsiteLotteryOption = z.infer<typeof websiteLotteryOptionSchema>;
export type WebsiteLotteryDraw = z.infer<typeof websiteLotteryDrawSchema>;
export type WebsiteLotteryPayload = z.infer<typeof websiteLotteryPayloadSchema>;
export type WebsiteLotteryOptionInput = z.infer<typeof websiteLotteryOptionInputSchema>;
export type WebsiteLotteryConfirmation = z.infer<typeof websiteLotteryConfirmationSchema>;
export type WebsiteLotteryConfirmInput = z.infer<typeof websiteLotteryConfirmInputSchema>;
export type WebsiteLotteryTeacherResult = z.infer<typeof websiteLotteryTeacherResultSchema>;
export type WebsiteLotteryTeacherResults = z.infer<typeof websiteLotteryTeacherResultsSchema>;
