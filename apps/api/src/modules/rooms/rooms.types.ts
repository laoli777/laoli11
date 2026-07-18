import type { UserRole } from "@prisma/client";
import type { PublicRoomMember, PublicRoomSummary } from "contracts";

export type CurrentUser = {
  id: string;
  role: UserRole;
  displayName: string;
};

export type PublicRoomDetail = {
  room: PublicRoomSummary;
  members: PublicRoomMember[];
};

export type PublicRoomJoinResult = {
  room: PublicRoomSummary;
  nextAvailableRoomId: string | null;
  nextAvailableRoom: PublicRoomSummary | null;
};
