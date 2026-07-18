DO $$ BEGIN
  CREATE TYPE "RoomVisibility" AS ENUM ('private', 'public', 'guild');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "RoomMemberStatus" AS ENUM ('active', 'left');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "Room" ADD COLUMN IF NOT EXISTS "visibility" "RoomVisibility" NOT NULL DEFAULT 'private';
ALTER TABLE "Room" ADD COLUMN IF NOT EXISTS "zone" TEXT;
ALTER TABLE "Room" ADD COLUMN IF NOT EXISTS "roomNumber" INTEGER;
ALTER TABLE "Room" ADD COLUMN IF NOT EXISTS "capacity" INTEGER;
ALTER TABLE "Room" ADD COLUMN IF NOT EXISTS "guildId" TEXT;

DO $$ BEGIN
  ALTER TABLE "Room"
    ADD CONSTRAINT "Room_guildId_fkey"
    FOREIGN KEY ("guildId") REFERENCES "Guild"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "Room_zone_roomNumber_key" ON "Room"("zone", "roomNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "Room_guildId_key" ON "Room"("guildId");

CREATE TABLE IF NOT EXISTS "RoomMember" (
  "id" TEXT NOT NULL,
  "roomId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "status" "RoomMemberStatus" NOT NULL DEFAULT 'active',
  "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "leftAt" TIMESTAMP(3),
  "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RoomMember_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RoomMember_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "RoomMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "RoomMember_roomId_userId_key" ON "RoomMember"("roomId", "userId");
CREATE INDEX IF NOT EXISTS "RoomMember_roomId_status_joinedAt_idx" ON "RoomMember"("roomId", "status", "joinedAt");
CREATE INDEX IF NOT EXISTS "RoomMember_userId_status_lastSeenAt_idx" ON "RoomMember"("userId", "status", "lastSeenAt");
