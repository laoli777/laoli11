import { z } from "zod";

export const publicRoomZoneSchema = z.string().trim().min(1).max(80);

export const publicRoomSummarySchema = z.object({
  roomId: z.string().trim().min(1),
  zone: publicRoomZoneSchema,
  roomNumber: z.number().int().positive(),
  displayName: z.string().trim().min(1).max(120),
  memberCount: z.number().int().min(0).max(10),
  capacity: z.literal(10),
  isFull: z.boolean(),
  isMember: z.boolean(),
  nextAvailableRoomId: z.string().trim().min(1).nullable()
});

export const publicRoomMemberSchema = z.object({
  userId: z.string().trim().min(1),
  displayName: z.string().trim().min(1).max(120),
  joinedAt: z.string().datetime()
});

export type PublicRoomSummary = z.infer<typeof publicRoomSummarySchema>;
export type PublicRoomMember = z.infer<typeof publicRoomMemberSchema>;
