CREATE TABLE "WebsiteShowcaseWork" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "dayId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "drawId" TEXT NOT NULL,
    "projectUrl" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "WebsiteShowcaseWork_dayId_fkey" FOREIGN KEY ("dayId") REFERENCES "QuestDay" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "WebsiteShowcaseWork_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "WebsiteShowcaseWork_drawId_fkey" FOREIGN KEY ("drawId") REFERENCES "WebsiteLotteryDraw" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "WebsiteShowcaseWork_drawId_key" ON "WebsiteShowcaseWork"("drawId");
CREATE UNIQUE INDEX "WebsiteShowcaseWork_dayId_studentId_key" ON "WebsiteShowcaseWork"("dayId", "studentId");
CREATE INDEX "WebsiteShowcaseWork_dayId_updatedAt_idx" ON "WebsiteShowcaseWork"("dayId", "updatedAt");

CREATE TABLE "WebsiteShowcaseRating" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workId" TEXT NOT NULL,
    "reviewerId" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "comment" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "WebsiteShowcaseRating_workId_fkey" FOREIGN KEY ("workId") REFERENCES "WebsiteShowcaseWork" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "WebsiteShowcaseRating_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "WebsiteShowcaseRating_workId_reviewerId_key" ON "WebsiteShowcaseRating"("workId", "reviewerId");
CREATE INDEX "WebsiteShowcaseRating_workId_createdAt_idx" ON "WebsiteShowcaseRating"("workId", "createdAt");
CREATE INDEX "WebsiteShowcaseRating_reviewerId_updatedAt_idx" ON "WebsiteShowcaseRating"("reviewerId", "updatedAt");
