CREATE TABLE "StudentProgress" (
    "studentId" TEXT NOT NULL,
    "level" INTEGER NOT NULL DEFAULT 1,
    "agentConnectorOnboardingCompletedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudentProgress_pkey" PRIMARY KEY ("studentId")
);

ALTER TABLE "StudentProgress"
ADD CONSTRAINT "StudentProgress_studentId_fkey"
FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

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
