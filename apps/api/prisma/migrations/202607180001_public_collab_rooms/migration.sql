ALTER TABLE "Room" ADD COLUMN "visibility" TEXT NOT NULL DEFAULT 'private';
ALTER TABLE "Room" ADD COLUMN "zone" TEXT;
ALTER TABLE "Room" ADD COLUMN "roomNumber" INTEGER;
ALTER TABLE "Room" ADD COLUMN "capacity" INTEGER;
ALTER TABLE "Room" ADD COLUMN "guildId" TEXT REFERENCES "Guild"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE UNIQUE INDEX "Room_zone_roomNumber_key" ON "Room"("zone", "roomNumber");
CREATE UNIQUE INDEX "Room_guildId_key" ON "Room"("guildId");

CREATE TABLE "RoomMember" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "roomId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "joinedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leftAt" DATETIME,
    "lastSeenAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RoomMember_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RoomMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "RoomMember_roomId_userId_key" ON "RoomMember"("roomId", "userId");
CREATE INDEX "RoomMember_roomId_status_joinedAt_idx" ON "RoomMember"("roomId", "status", "joinedAt");
CREATE INDEX "RoomMember_userId_status_lastSeenAt_idx" ON "RoomMember"("userId", "status", "lastSeenAt");
