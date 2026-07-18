import { z } from "zod";

export const showcaseRatingInputSchema = z.object({
  score: z.number().int().min(1).max(5),
  comment: z.string().trim().max(300).optional()
});

export const showcaseCommentSchema = z.object({
  id: z.string().min(1),
  score: z.number().int().min(1).max(5),
  comment: z.string().max(300),
  createdAt: z.string().datetime()
});

export const showcaseLeaderboardEntrySchema = z.object({
  id: z.string().min(1),
  rank: z.number().int().positive().nullable(),
  studentName: z.string().min(1),
  projectTitle: z.string().min(1).max(500),
  projectUrl: z.string().url(),
  finalScore: z.number().min(0).max(100).nullable(),
  studentRatingCount: z.number().int().nonnegative(),
  teacherRatingCount: z.number().int().nonnegative(),
  comments: z.array(showcaseCommentSchema)
});

export const showcaseViewerWorkSchema = z.object({
  id: z.string().min(1),
  projectTitle: z.string().min(1).max(500),
  projectUrl: z.string().url()
});

export const showcaseLeaderboardSchema = z.object({
  dayId: z.string().min(1),
  entries: z.array(showcaseLeaderboardEntrySchema),
  viewerWork: showcaseViewerWorkSchema.nullable(),
  canSubmitWork: z.boolean()
});

export const showcaseReviewableEntrySchema = z.object({
  id: z.string().min(1),
  projectTitle: z.string().min(1).max(500),
  projectUrl: z.string().url(),
  myRating: showcaseRatingInputSchema.nullable()
});

export const showcaseReviewablePayloadSchema = z.object({
  dayId: z.string().min(1),
  entries: z.array(showcaseReviewableEntrySchema)
});

export type ShowcaseRatingInput = z.infer<typeof showcaseRatingInputSchema>;
export type ShowcaseLeaderboardEntry = z.infer<typeof showcaseLeaderboardEntrySchema>;
export type ShowcaseLeaderboard = z.infer<typeof showcaseLeaderboardSchema>;
export type ShowcaseReviewableEntry = z.infer<typeof showcaseReviewableEntrySchema>;
export type ShowcaseReviewablePayload = z.infer<typeof showcaseReviewablePayloadSchema>;
