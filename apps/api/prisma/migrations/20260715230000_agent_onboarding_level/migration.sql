CREATE TABLE "StudentProgress" (
    "studentId" TEXT NOT NULL PRIMARY KEY,
    "level" INTEGER NOT NULL DEFAULT 1,
    "agentConnectorOnboardingCompletedAt" DATETIME,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "StudentProgress_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

INSERT INTO "StudentProgress" (
    "studentId",
    "level",
    "agentConnectorOnboardingCompletedAt",
    "updatedAt"
)
SELECT
    "connector"."studentId",
    6,
    MIN("connector"."connectedAt"),
    CURRENT_TIMESTAMP
FROM "AgentConnector" AS "connector"
INNER JOIN "User" AS "owner" ON "owner"."id" = "connector"."studentId"
WHERE "owner"."role" = 'student'
GROUP BY "connector"."studentId";
