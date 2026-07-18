import { describe, expect, it } from "vitest";
import { showcaseLeaderboardSchema, showcaseRatingInputSchema } from "./showcase.js";

describe("showcase contracts", () => {
  it("keeps a human aesthetic rating and anonymous comment within its boundary", () => {
    expect(showcaseRatingInputSchema.parse({ score: 5, comment: "主视觉很有记忆点。" }))
      .toEqual({ score: 5, comment: "主视觉很有记忆点。" });
  });

  it("exposes public work data without reviewer identities", () => {
    const payload = showcaseLeaderboardSchema.parse({
      dayId: "day-1",
      entries: [{
        id: "work-1",
        rank: 1,
        studentName: "Lin",
        projectTitle: "校园失物招领网站",
        projectUrl: "https://example.com/lost-and-found",
        finalScore: 92,
        studentRatingCount: 3,
        teacherRatingCount: 1,
        comments: [{
          id: "rating-1",
          score: 5,
          comment: "色彩和版式很统一。",
          createdAt: "2026-07-16T01:00:00.000Z"
        }]
      }],
      viewerWork: null,
      canSubmitWork: false
    });

    expect(payload.entries[0].comments[0]).not.toHaveProperty("reviewerName");
  });
});
