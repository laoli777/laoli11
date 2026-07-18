import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException
} from "@nestjs/common";
import { Prisma, RoomMemberStatus, RoomType, RoomVisibility, UserRole } from "@prisma/client";
import type { PublicRoomMember, PublicRoomSummary } from "contracts";
import { PrismaService } from "../../prisma/prisma.service";
import type { CurrentUser, PublicRoomDetail, PublicRoomJoinResult } from "./rooms.types";

type PrismaReader = Prisma.TransactionClient | PrismaService;

const PUBLIC_ROOM_CAPACITY = 10;
const DISPLAY_NAME_BY_ZONE: Record<string, string> = {
  "collab-room": "协作室"
};

@Injectable()
export class PublicRoomsService {
  private readonly joinTails = new Map<string, Promise<void>>();

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async list(zone: string, query: string | undefined, user: CurrentUser): Promise<PublicRoomSummary[]> {
    this.assertAuthenticated(user);
    const normalizedZone = this.normalizeZone(zone);
    const rooms = await this.prisma.room.findMany({
      where: {
        visibility: RoomVisibility.public,
        zone: normalizedZone,
        ...(query?.trim()
          ? {
              OR: [
                { id: { contains: query.trim() } },
                { name: { contains: query.trim() } }
              ]
            }
          : {})
      },
      include: { members: { where: { status: RoomMemberStatus.active } } },
      orderBy: { roomNumber: "asc" }
    });
    const nextAvailableRoomId = this.firstAvailableRoomId(rooms);
    return rooms.map((room) => this.toSummary(room, user.id, nextAvailableRoomId));
  }

  async getDetail(roomId: string, user: CurrentUser): Promise<PublicRoomDetail> {
    this.assertAuthenticated(user);
    const room = await this.getPublicRoom(this.prisma, roomId);
    const allRooms = await this.prisma.room.findMany({
      where: { visibility: RoomVisibility.public, zone: room.zone ?? undefined },
      include: { members: { where: { status: RoomMemberStatus.active } } },
      orderBy: { roomNumber: "asc" }
    });
    const activeMembers = room.members.filter((member) => member.status === RoomMemberStatus.active);
    const members = await this.prisma.roomMember.findMany({
      where: { roomId, status: RoomMemberStatus.active },
      include: { user: { select: { id: true, displayName: true } } },
      orderBy: { joinedAt: "asc" }
    });
    return {
      room: this.toSummary(
        { ...room, members: activeMembers },
        user.id,
        this.firstAvailableRoomId(allRooms)
      ),
      members: members.map((member) => this.toMember(member))
    };
  }

  async join(roomId: string, user: CurrentUser): Promise<PublicRoomJoinResult> {
    this.assertStudent(user);
    return this.withJoinLock(roomId, () => this.joinInTransaction(roomId, user));
  }

  private async joinInTransaction(roomId: string, user: CurrentUser): Promise<PublicRoomJoinResult> {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        return await this.prisma.$transaction(async (tx) => {
      await this.lockRoomForJoin(tx, roomId);
      const room = await this.getPublicRoom(tx, roomId);
      const activeMembership = await tx.roomMember.findFirst({
        where: {
          userId: user.id,
          status: RoomMemberStatus.active,
          room: { visibility: RoomVisibility.public }
        },
        include: { room: { include: { members: { where: { status: RoomMemberStatus.active } } } } }
      });
      if (activeMembership?.roomId !== undefined && activeMembership.roomId !== room.id) {
        throw new ConflictException({
          code: "ALREADY_IN_PUBLIC_ROOM",
          roomId: activeMembership.roomId
        });
      }

      if (activeMembership?.roomId === room.id) {
        const rooms = await this.listZoneRooms(tx, room.zone!);
        const nextAvailableRoomId = this.firstAvailableRoomId(rooms);
        return {
          room: this.toSummary(activeMembership.room, user.id, nextAvailableRoomId),
          nextAvailableRoomId,
          nextAvailableRoom: this.findSummary(rooms, nextAvailableRoomId, user.id)
        };
      }

      const activeMembers = await tx.roomMember.count({
        where: { roomId, status: RoomMemberStatus.active }
      });
      if (activeMembers >= PUBLIC_ROOM_CAPACITY) {
        const nextRoom = await this.ensureNextRoom(tx, room.zone!);
        const rooms = await this.listZoneRooms(tx, room.zone!);
        const nextAvailableRoomId = nextRoom.id;
        throw new ConflictException({
          code: "ROOM_FULL",
          nextAvailableRoomId,
          nextAvailableRoom: this.findSummary(rooms, nextAvailableRoomId, user.id)
        });
      }

      const now = new Date();
      await tx.roomMember.upsert({
        where: { roomId_userId: { roomId, userId: user.id } },
        create: { roomId, userId: user.id, status: RoomMemberStatus.active, joinedAt: now, lastSeenAt: now },
        update: { status: RoomMemberStatus.active, joinedAt: now, leftAt: null, lastSeenAt: now }
      });

      let nextCreated = null;
      if (activeMembers + 1 === PUBLIC_ROOM_CAPACITY) {
        nextCreated = await this.ensureNextRoom(tx, room.zone!);
      }
      const rooms = await this.listZoneRooms(tx, room.zone!);
      const joinedRoom = rooms.find((candidate) => candidate.id === roomId);
      if (!joinedRoom) throw new NotFoundException("Public room was not found");
      const nextAvailableRoomId = this.firstAvailableRoomId(rooms);
      return {
        room: this.toSummary(joinedRoom, user.id, nextAvailableRoomId),
        nextAvailableRoomId,
        nextAvailableRoom: this.findSummary(rooms, nextCreated?.id ?? nextAvailableRoomId, user.id)
      };
        }, {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          maxWait: 10_000,
          timeout: 15_000
        });
      } catch (error) {
        if (this.isRetryableTransactionError(error) && attempt < 2) continue;
        throw error;
      }
    }
    throw new ConflictException("Public room join could not be completed");
  }

  async leave(roomId: string, user: CurrentUser): Promise<PublicRoomSummary> {
    this.assertStudent(user);
    return this.prisma.$transaction(async (tx) => {
      const room = await this.getPublicRoom(tx, roomId);
      const member = await tx.roomMember.findUnique({ where: { roomId_userId: { roomId, userId: user.id } } });
      if (member?.status === RoomMemberStatus.active) {
        await tx.roomMember.update({
          where: { id: member.id },
          data: { status: RoomMemberStatus.left, leftAt: new Date(), lastSeenAt: new Date() }
        });
      }
      const rooms = await this.listZoneRooms(tx, room.zone!);
      const updatedRoom = rooms.find((candidate) => candidate.id === roomId);
      if (!updatedRoom) throw new NotFoundException("Public room was not found");
      return this.toSummary(updatedRoom, user.id, this.firstAvailableRoomId(rooms));
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  private async getPublicRoom(db: PrismaReader, roomId: string) {
    const room = await db.room.findFirst({
      where: { id: roomId, visibility: RoomVisibility.public },
      include: { members: { where: { status: RoomMemberStatus.active } } }
    });
    if (!room || !room.zone || !room.roomNumber || room.capacity !== PUBLIC_ROOM_CAPACITY) {
      throw new NotFoundException("Public room was not found");
    }
    return room;
  }

  private async listZoneRooms(db: PrismaReader, zone: string) {
    return db.room.findMany({
      where: { visibility: RoomVisibility.public, zone },
      include: { members: { where: { status: RoomMemberStatus.active } } },
      orderBy: { roomNumber: "asc" }
    });
  }

  private async ensureNextRoom(tx: Prisma.TransactionClient, zone: string) {
    const rooms = await tx.room.findMany({
      where: { visibility: RoomVisibility.public, zone },
      include: { members: { where: { status: RoomMemberStatus.active } } },
      orderBy: { roomNumber: "desc" },
    });
    const availableRoom = rooms.find((room) => room.members.length < (room.capacity ?? PUBLIC_ROOM_CAPACITY));
    if (availableRoom) return availableRoom;
    const nextNumber = (rooms[0]?.roomNumber ?? 0) + 1;
    const id = this.toRoomId(zone, nextNumber);
    return tx.room.upsert({
      where: { id },
      create: {
        id,
        type: RoomType.workshop,
        name: this.toDisplayName(zone, nextNumber),
        visibility: RoomVisibility.public,
        zone,
        roomNumber: nextNumber,
        capacity: PUBLIC_ROOM_CAPACITY
      },
      update: {}
    });
  }

  private toSummary(
    room: { id: string; name: string; zone: string | null; roomNumber: number | null; capacity: number | null; members: Array<{ userId: string }> },
    userId: string,
    nextAvailableRoomId: string | null
  ): PublicRoomSummary {
    const memberCount = room.members.length;
    return {
      roomId: room.id,
      zone: room.zone ?? "",
      roomNumber: room.roomNumber ?? 0,
      displayName: room.name,
      memberCount,
      capacity: PUBLIC_ROOM_CAPACITY,
      isFull: memberCount >= PUBLIC_ROOM_CAPACITY,
      isMember: room.members.some((member) => member.userId === userId),
      nextAvailableRoomId
    };
  }

  private toMember(member: { user: { id: string; displayName: string }; joinedAt: Date }): PublicRoomMember {
    return { userId: member.user.id, displayName: member.user.displayName, joinedAt: member.joinedAt.toISOString() };
  }

  private findSummary(
    rooms: Array<{ id: string; name: string; zone: string | null; roomNumber: number | null; capacity: number | null; members: Array<{ userId: string }> }>,
    roomId: string | null,
    userId: string
  ) {
    const room = rooms.find((candidate) => candidate.id === roomId);
    return room ? this.toSummary(room, userId, this.firstAvailableRoomId(rooms)) : null;
  }

  private firstAvailableRoomId(rooms: Array<{ id: string; capacity: number | null; members: unknown[] }>) {
    return rooms.find((room) => room.members.length < (room.capacity ?? PUBLIC_ROOM_CAPACITY))?.id ?? null;
  }

  private normalizeZone(zone: string) {
    const value = zone?.trim().toLowerCase();
    if (!value) throw new BadRequestException("zone is required");
    return value;
  }

  private async withJoinLock<T>(roomId: string, action: () => Promise<T>): Promise<T> {
    const previous = this.joinTails.get(roomId) ?? Promise.resolve();
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = previous.then(() => gate);
    this.joinTails.set(roomId, tail);
    await previous;
    try {
      return await action();
    } finally {
      release?.();
      void tail.finally(() => {
        if (this.joinTails.get(roomId) === tail) this.joinTails.delete(roomId);
      });
    }
  }

  private async lockRoomForJoin(tx: Prisma.TransactionClient, roomId: string) {
    // PostgreSQL deployments may have multiple API instances. Locking the Room row
    // makes the capacity count and RoomMember upsert serializable across processes.
    // SQLite has no `FOR UPDATE`; its local test path is protected by the queue above.
    if (!process.env.DATABASE_URL?.startsWith("file:")) {
      await tx.$queryRaw`SELECT "id" FROM "Room" WHERE "id" = ${roomId} FOR UPDATE`;
    }
  }

  private isRetryableTransactionError(error: unknown) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
    return error.code === "P2034" || error.code === "P2002";
  }

  private toRoomId(zone: string, roomNumber: number) {
    return `${zone}-${String(roomNumber).padStart(3, "0")}`;
  }

  private toDisplayName(zone: string, roomNumber: number) {
    return `${DISPLAY_NAME_BY_ZONE[zone] ?? zone}-${String(roomNumber).padStart(3, "0")}`;
  }

  private assertAuthenticated(user: CurrentUser) {
    if (user.role !== UserRole.student && user.role !== UserRole.teacher) {
      throw new ForbiddenException("Student or teacher access required");
    }
  }

  private assertStudent(user: CurrentUser) {
    if (user.role !== UserRole.student) throw new ForbiddenException("Student access required");
  }
}
