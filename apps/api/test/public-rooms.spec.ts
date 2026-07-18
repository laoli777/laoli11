import type { CanActivate, ExecutionContext, INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { PrismaClient, UserRole } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { seedDatabase } from "../prisma/seed";
import { AuthGuard } from "../src/modules/auth/auth.guard";
import { PublicRoomsController } from "../src/modules/rooms/public-rooms.controller";
import { PublicRoomsService } from "../src/modules/rooms/public-rooms.service";
import { PrismaModule } from "../src/prisma/prisma.module";
import { prepareTestDatabase } from "./support/test-database";

class PublicRoomTestAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const requestData = context.switchToHttp().getRequest<{
      headers: Record<string, string | undefined>;
      authSession?: { user: { id: string; role: UserRole; displayName: string } };
    }>();
    const id = requestData.headers["x-user-id"] ?? "";
    const role = requestData.headers["x-user-role"] === UserRole.teacher
      ? UserRole.teacher
      : UserRole.student;
    requestData.authSession = { user: { id, role, displayName: id } };
    return true;
  }
}

describe("public collaboration rooms", () => {
  let app: INestApplication;
  let prisma: PrismaClient;

  function asStudent(req: request.Test, id: string) {
    return req.set("x-user-id", id).set("x-user-role", UserRole.student);
  }

  beforeAll(async () => {
    prisma = await prepareTestDatabase("public-rooms");
    const moduleRef = await Test.createTestingModule({
      imports: [PrismaModule],
      controllers: [PublicRoomsController],
      providers: [PublicRoomsService]
    })
      .overrideGuard(AuthGuard)
      .useClass(PublicRoomTestAuthGuard)
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  beforeEach(async () => {
    await seedDatabase(prisma);
  });

  afterAll(async () => {
    if (app) await app.close();
    await prisma.$disconnect();
  });

  it("lets a student search and join a public room without a guild", async () => {
    const list = await asStudent(
      request(app.getHttpServer()).get("/rooms/public?zone=collab-room&query=001"),
      "student-3"
    );
    expect(list.status).toBe(200);
    expect(list.body[0]).toMatchObject({
      roomId: "collab-room-001",
      capacity: 10,
      isMember: false
    });

    const join = await asStudent(
      request(app.getHttpServer()).post("/rooms/public/collab-room-001/join"),
      "student-3"
    );
    expect(join.status).toBe(201);
    expect(join.body.room).toMatchObject({
      roomId: "collab-room-001",
      memberCount: 1,
      isMember: true
    });
  });

  it("creates collab-room-002 immediately after the tenth successful join", async () => {
    await prisma.user.createMany({
      data: Array.from({ length: 10 }, (_, index) => ({
        id: `public-student-${index + 1}`,
        role: UserRole.student,
        email: `public-${index + 1}@academy.test`,
        passwordHash: "unused",
        displayName: `Public ${index + 1}`
      }))
    });

    for (let index = 1; index <= 10; index += 1) {
      const response = await asStudent(
        request(app.getHttpServer()).post("/rooms/public/collab-room-001/join"),
        `public-student-${index}`
      );
      expect(response.status).toBe(201);
    }

    const next = await prisma.room.findUnique({ where: { id: "collab-room-002" } });
    expect(next).toMatchObject({ zone: "collab-room", roomNumber: 2, capacity: 10 });
  });

  it("rejects the eleventh active member and exposes the next room", async () => {
    await prisma.user.createMany({
      data: Array.from({ length: 11 }, (_, index) => ({
        id: `capacity-student-${index + 1}`,
        role: UserRole.student,
        email: `capacity-${index + 1}@academy.test`,
        passwordHash: "unused",
        displayName: `Capacity ${index + 1}`
      }))
    });
    for (let index = 1; index <= 10; index += 1) {
      await asStudent(
        request(app.getHttpServer()).post("/rooms/public/collab-room-001/join"),
        `capacity-student-${index}`
      );
    }

    const response = await asStudent(
      request(app.getHttpServer()).post("/rooms/public/collab-room-001/join"),
      "capacity-student-11"
    );
    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({
      code: "ROOM_FULL",
      nextAvailableRoomId: "collab-room-002"
    });
  });

  it("leaves idempotently and releases a public-room seat", async () => {
    const firstJoin = await asStudent(
      request(app.getHttpServer()).post("/rooms/public/collab-room-001/join"),
      "student-3"
    );
    expect(firstJoin.status).toBe(201);
    const leave = await asStudent(
      request(app.getHttpServer()).post("/rooms/public/collab-room-001/leave"),
      "student-3"
    );
    expect(leave.status).toBe(201);
    expect(leave.body).toMatchObject({ memberCount: 0, isMember: false });
    const repeated = await asStudent(
      request(app.getHttpServer()).post("/rooms/public/collab-room-001/leave"),
      "student-3"
    );
    expect(repeated.status).toBe(201);
  });

  it("keeps exactly ten active members when twenty students join concurrently", async () => {
    await prisma.user.createMany({
      data: Array.from({ length: 20 }, (_, index) => ({
        id: `parallel-student-${index + 1}`,
        role: UserRole.student,
        email: `parallel-${index + 1}@academy.test`,
        passwordHash: "unused",
        displayName: `Parallel ${index + 1}`
      }))
    });
    const responses = await Promise.all(
      Array.from({ length: 20 }, (_, index) => asStudent(
        request(app.getHttpServer()).post("/rooms/public/collab-room-001/join"),
        `parallel-student-${index + 1}`
      ))
    );
    expect(responses.filter((response) => response.status === 201)).toHaveLength(10);
    expect(responses.filter((response) => response.status === 409)).toHaveLength(10);
    expect(await prisma.roomMember.count({
      where: { roomId: "collab-room-001", status: "active" }
    })).toBe(10);
  });
});
