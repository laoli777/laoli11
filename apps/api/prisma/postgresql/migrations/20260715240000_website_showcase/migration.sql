CREATE TABLE "WebsiteShowcaseWork" (
    "id" TEXT NOT NULL,
    "dayId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "drawId" TEXT NOT NULL,
    "projectUrl" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WebsiteShowcaseWork_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WebsiteShowcaseWork_drawId_key" ON "WebsiteShowcaseWork"("drawId");
CREATE UNIQUE INDEX "WebsiteShowcaseWork_dayId_studentId_key" ON "WebsiteShowcaseWork"("dayId", "studentId");
CREATE INDEX "WebsiteShowcaseWork_dayId_updatedAt_idx" ON "WebsiteShowcaseWork"("dayId", "updatedAt");

ALTER TABLE "WebsiteShowcaseWork" ADD CONSTRAINT "WebsiteShowcaseWork_dayId_fkey" FOREIGN KEY ("dayId") REFERENCES "QuestDay"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WebsiteShowcaseWork" ADD CONSTRAINT "WebsiteShowcaseWork_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WebsiteShowcaseWork" ADD CONSTRAINT "WebsiteShowcaseWork_drawId_fkey" FOREIGN KEY ("drawId") REFERENCES "WebsiteLotteryDraw"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "WebsiteShowcaseRating" (
    "id" TEXT NOT NULL,
    "workId" TEXT NOT NULL,
    "reviewerId" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "comment" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WebsiteShowcaseRating_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WebsiteShowcaseRating_workId_reviewerId_key" ON "WebsiteShowcaseRating"("workId", "reviewerId");
CREATE INDEX "WebsiteShowcaseRating_workId_createdAt_idx" ON "WebsiteShowcaseRating"("workId", "createdAt");
CREATE INDEX "WebsiteShowcaseRating_reviewerId_updatedAt_idx" ON "WebsiteShowcaseRating"("reviewerId", "updatedAt");

ALTER TABLE "WebsiteShowcaseRating" ADD CONSTRAINT "WebsiteShowcaseRating_workId_fkey" FOREIGN KEY ("workId") REFERENCES "WebsiteShowcaseWork"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WebsiteShowcaseRating" ADD CONSTRAINT "WebsiteShowcaseRating_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
