import { z } from "zod";

export const guildMembershipRoleSchema = z.enum([
  "leader",
  "vice_leader",
  "member",
  "visitor"
]);

export const guildMembershipStatusSchema = z.enum([
  "active",
  "invited",
  "requested",
  "declined",
  "removed"
]);

export const createGuildSchema = z.object({
  name: z.string().trim().min(2).max(40),
  description: z.string().trim().min(10).max(240)
});

export const createGuildInvitationSchema = z.object({
  email: z.string().trim().email().max(254)
});

export const updateGuildMemberRoleSchema = z.object({
  role: z.enum(["vice_leader", "member"])
});

export const createGuildMeetingSchema = z.object({
  title: z.string().trim().min(2).max(80),
  agenda: z.string().trim().min(2).max(500)
});

export const guildMembershipSchema = z.object({
  id: z.string().trim().min(1),
  guildId: z.string().trim().min(1),
  userId: z.string().trim().min(1),
  role: guildMembershipRoleSchema,
  status: guildMembershipStatusSchema,
  invitedById: z.string().trim().min(1).nullable(),
  invitedAt: z.string().datetime().nullable(),
  respondedAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime()
});

export const guildInvitationSchema = guildMembershipSchema.extend({
  guildName: z.string().trim().min(1).max(40),
  inviterName: z.string().trim().min(1).max(120),
  inviteeEmail: z.string().trim().email().max(254)
});

export const guildJoinRequestSchema = guildMembershipSchema.extend({
  guildName: z.string().trim().min(1).max(40),
  applicantName: z.string().trim().min(1).max(120),
  applicantEmail: z.string().trim().email().max(254)
});

export const guildMeetingSchema = z.object({
  id: z.string().trim().min(1),
  guildId: z.string().trim().min(1),
  title: z.string().trim().min(1).max(80),
  agenda: z.string().trim().min(1).max(500),
  status: z.enum(["active", "ended"]),
  startedById: z.string().trim().min(1),
  startedByName: z.string().trim().min(1),
  startedAt: z.string().datetime(),
  endedAt: z.string().datetime().nullable()
});

export const guildWorkspaceSchema = z.object({
  guildId: z.string().trim().min(1),
  guildName: z.string().trim().min(1).max(40),
  roomId: z.string().trim().min(1),
  roomName: z.string().trim().min(1),
  memberRole: guildMembershipRoleSchema,
  canManageMeeting: z.boolean(),
  activeMeeting: guildMeetingSchema.nullable()
});

export type GuildMembershipRole = z.infer<typeof guildMembershipRoleSchema>;
export type GuildMembershipStatus = z.infer<typeof guildMembershipStatusSchema>;
export type CreateGuild = z.infer<typeof createGuildSchema>;
export type CreateGuildInvitation = z.infer<typeof createGuildInvitationSchema>;
export type UpdateGuildMemberRole = z.infer<typeof updateGuildMemberRoleSchema>;
export type CreateGuildMeeting = z.infer<typeof createGuildMeetingSchema>;
export type GuildMembership = z.infer<typeof guildMembershipSchema>;
export type GuildInvitation = z.infer<typeof guildInvitationSchema>;
export type GuildJoinRequest = z.infer<typeof guildJoinRequestSchema>;
export type GuildMeeting = z.infer<typeof guildMeetingSchema>;
export type GuildWorkspace = z.infer<typeof guildWorkspaceSchema>;
