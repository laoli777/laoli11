import { z } from "zod";

const countSchema = z.number().int().nonnegative();
const idSchema = z.string().trim().min(1);

export const teacherDashboardProgressStatusSchema = z.enum([
  "not_started",
  "submitted",
  "reviewed",
]);

export const teacherDashboardConnectorStatusSchema = z.enum([
  "not_connected",
  "offline",
  "online",
]);

export const teacherDashboardAgentTaskStatusSchema = z.enum([
  "blocked",
  "queued",
  "leased",
  "running",
  "completed",
  "failed",
  "needs_teacher",
  "cancelled",
]);

export const teacherDashboardAttentionSeveritySchema = z.enum([
  "warning",
  "critical",
]);

export const teacherDashboardAttentionReasonSchema = z.enum([
  "help_blocked",
  "help_requested",
  "review_needs_teacher",
  "agent_failed",
  "agent_needs_teacher",
  "overdue_not_submitted",
]);

export const teacherDashboardStudentSchema = z.object({
  studentId: idSchema,
  displayName: z.string().trim().min(1),
  cohortName: z.string().trim().min(1),
  progressStatus: teacherDashboardProgressStatusSchema,
  connectorStatus: teacherDashboardConnectorStatusSchema,
  agentTaskStatus: teacherDashboardAgentTaskStatusSchema.nullable(),
  attentionSeverity: teacherDashboardAttentionSeveritySchema.nullable(),
  attentionReasons: z.array(teacherDashboardAttentionReasonSchema),
});

export const teacherDashboardAttentionItemSchema = z.object({
  studentId: idSchema,
  displayName: z.string().trim().min(1),
  severity: teacherDashboardAttentionSeveritySchema,
  reasons: z.array(teacherDashboardAttentionReasonSchema).min(1),
});

export const teacherDashboardSchema = z.object({
  generatedAt: z.string().datetime(),
  scope: z.object({
    courseWorldId: idSchema,
    dayId: idSchema,
    dayTitle: z.string(),
    cohorts: z.array(z.object({ id: idSchema, name: z.string().trim().min(1) })),
  }),
  summary: z.object({
    totalStudents: countSchema,
    onlineAgents: countSchema,
    completionRate: z.number().min(0).max(100),
    pendingReviews: countSchema,
    openHelpRequests: countSchema,
    attentionCount: countSchema,
  }),
  progress: z.object({
    total: countSchema,
    notStarted: countSchema,
    submitted: countSchema,
    reviewed: countSchema,
    completionRate: z.number().min(0).max(100),
  }),
  reviews: z.object({
    queued: countSchema,
    pendingTeacherDecision: countSchema,
    needsTeacher: countSchema,
    reviewedToday: countSchema,
    flagged: countSchema,
  }),
  agents: z.object({
    notConnected: countSchema,
    offline: countSchema,
    online: countSchema,
    working: countSchema,
    tasks: z.object({
      queued: countSchema,
      running: countSchema,
      completedToday: countSchema,
      failed: countSchema,
      needsTeacher: countSchema,
    }),
  }),
  help: z.object({
    open: countSchema,
    claimed: countSchema,
    resolvedToday: countSchema,
    byCategory: z.object({
      blocked: countSchema,
      environment: countSchema,
      question: countSchema,
      review: countSchema,
      other: countSchema,
    }),
  }),
  attention: z.array(teacherDashboardAttentionItemSchema),
  students: z.array(teacherDashboardStudentSchema),
});

export type TeacherDashboard = z.infer<typeof teacherDashboardSchema>;
export type TeacherDashboardStudent = z.infer<
  typeof teacherDashboardStudentSchema
>;
export type TeacherDashboardAttentionItem = z.infer<
  typeof teacherDashboardAttentionItemSchema
>;
export type TeacherDashboardAttentionReason = z.infer<
  typeof teacherDashboardAttentionReasonSchema
>;
export type TeacherDashboardAttentionSeverity = z.infer<
  typeof teacherDashboardAttentionSeveritySchema
>;
