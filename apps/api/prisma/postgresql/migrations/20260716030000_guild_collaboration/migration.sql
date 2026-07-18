ALTER TYPE "GuildMembershipRole" ADD VALUE IF NOT EXISTS 'vice_leader';
ALTER TYPE "MembershipStatus" ADD VALUE IF NOT EXISTS 'requested';

CREATE TYPE "GuildMeetingStatus" AS ENUM ('active', 'ended');

CREATE TABLE "GuildMeeting" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "agenda" TEXT NOT NULL,
    "status" "GuildMeetingStatus" NOT NULL DEFAULT 'active',
    "startedById" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "GuildMeeting_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "GuildMeeting_guildId_status_startedAt_idx" ON "GuildMeeting"("guildId", "status", "startedAt");
CREATE INDEX "GuildMeeting_startedById_startedAt_idx" ON "GuildMeeting"("startedById", "startedAt");

ALTER TABLE "GuildMeeting" ADD CONSTRAINT "GuildMeeting_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GuildMeeting" ADD CONSTRAINT "GuildMeeting_startedById_fkey" FOREIGN KEY ("startedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
