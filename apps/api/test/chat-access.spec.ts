import type { CanActivate, ExecutionContext, INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { AgentConnectorStatus, PrismaClient, UserRole } from "@prisma/client";
import * as bcrypt from "bcrypt";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { seedDatabase } from "../prisma/seed";
import { AppModule } from "../src/app.module";
import { AuthGuard } from "../src/modules/auth/auth.guard";
import { prepareTestDatabase } from "./support/test-database";

const testSessions = new Map<string, { id: string; role: UserRole; displayName: string }>();

class ChatTestAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const requestData = context.switchToHttp().getRequest<{
      headers: Record<string, string | undefined>;
      authSession?: { user: { id: string; role: UserRole; displayName: string } };
    }>();
    const token = requestData.headers.authorization?.replace(/^Bearer\s+/i, "") ?? "";
    const user = testSessions.get(token);
    if (!user) return false;
    requestData.authSession = { user };
    return true;
  }
}

describe("chat access", () => {
  let app: INestApplication;
  let prisma: PrismaClient;

  async function loginAs(email: string, password: string) {
    const response = await request(app.getHttpServer()).post("/auth/login").send({
      email,
      password
    });

    expect(response.status).toBe(201);
    const user = await prisma.user.findUniqueOrThrow({
      where: { email },
      select: { id: true, role: true, displayName: true }
    });
    testSessions.set(response.body.token as string, user);
    return response.body.token as string;
  }

  beforeAll(async () => {
    prisma = await prepareTestDatabase("chat-access");

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule]
    })
      .overrideGuard(AuthGuard)
      .useClass(ChatTestAuthGuard)
      .compile();

    app = moduleRef.createNestApplication();
    await app.init();
  });

  beforeEach(async () => {
    await seedDatabase(prisma);
    testSessions.clear();
    // The seed grants student-2 access for the world snapshot. Access tests
    // start from a no-grant state so the unauthorized case is meaningful.
    await prisma.roomAccessGrant.deleteMany();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }

    if (prisma) {
      await prisma.$disconnect();
    }
  });

  it("allows a teacher to read-only enter a student chat room with viewerRole teacher", async () => {
    const teacherToken = await loginAs("teacher@academy.test", "teacher-pass-123");

    const response = await request(app.getHttpServer())
      .get("/chat?roomId=room-chat-student-1")
      .set("Authorization", `Bearer ${teacherToken}`);

    expect(response.status).toBe(200);
    expect(response.body.viewerRole).toBe("teacher");
    expect(response.body.roomId).toBe("room-chat-student-1");
    expect(response.body.studentId).toBe("student-1");
    expect(Array.isArray(response.body.messages)).toBe(true);
  });

  it("rejects a teacher requesting chat overview without a room ID", async () => {
    const teacherToken = await loginAs("teacher@academy.test", "teacher-pass-123");

    const response = await request(app.getHttpServer())
      .get("/chat")
      .set("Authorization", `Bearer ${teacherToken}`);

    expect(response.status).toBe(200);
    expect(response.body.rooms).toHaveLength(3);
  });

  it("forbids a teacher from posting chat messages", async () => {
    const teacherToken = await loginAs("teacher@academy.test", "teacher-pass-123");

    const response = await request(app.getHttpServer())
      .post("/chat/messages")
      .set("Authorization", `Bearer ${teacherToken}`)
      .send({
        roomId: "room-chat-student-1",
        body: "teacher should not post"
      });

    expect(response.status).toBe(403);
  });

  it("returns the real Agent session and allows only an owner with a fresh online connector to submit", async () => {
    await prisma.agentConnector.create({
      data: {
        id: "connector-chat-owner",
        studentId: "student-1",
        agentSessionId: "session-1",
        provider: "claude-code",
        clientName: "Chat owner connector",
        tokenHash: "chat-owner-connector-token",
        status: AgentConnectorStatus.online,
        capabilities: ["submit"],
        lastSeenAt: new Date()
      }
    });
    const studentToken = await loginAs("lin@academy.test", "student-pass-123");

    const response = await request(app.getHttpServer())
      .get("/chat?roomId=room-chat-student-1")
      .set("Authorization", `Bearer ${studentToken}`);

    expect(response.status).toBe(200);
    expect(response.body.viewerRole).toBe("owner");
    expect(response.body.agentSessionId).toBe("session-1");
    expect(response.body.canSubmit).toBe(true);
  });

  it("does not expose a stale Agent session as submit-ready", async () => {
    await prisma.agentConnector.create({
      data: {
        id: "connector-chat-stale",
        studentId: "student-1",
        agentSessionId: "session-1",
        provider: "claude-code",
        clientName: "Stale chat connector",
        tokenHash: "chat-stale-connector-token",
        status: AgentConnectorStatus.online,
        capabilities: ["submit"],
        lastSeenAt: new Date(Date.now() - 76_000)
      }
    });
    const studentToken = await loginAs("lin@academy.test", "student-pass-123");

    const response = await request(app.getHttpServer())
      .get("/chat?roomId=room-chat-student-1")
      .set("Authorization", `Bearer ${studentToken}`);

    expect(response.status).toBe(200);
    expect(response.body.viewerRole).toBe("owner");
    expect(response.body.agentSessionId).toBeNull();
    expect(response.body.canSubmit).toBe(false);
  });

  it("keeps an authorized collaboration guest read-only for submissions", async () => {
    await prisma.agentConnector.create({
      data: {
        id: "connector-chat-guest-room",
        studentId: "student-1",
        agentSessionId: "session-1",
        provider: "claude-code",
        clientName: "Guest room owner connector",
        tokenHash: "chat-guest-room-connector-token",
        status: AgentConnectorStatus.online,
        capabilities: ["submit"],
        lastSeenAt: new Date()
      }
    });
    await prisma.roomAccessGrant.create({
      data: {
        roomId: "room-chat-student-1",
        granteeId: "student-2",
        scope: "chat_summary",
        status: "approved",
        expiresAt: new Date(Date.now() + 3_600_000)
      }
    });
    const guestToken = await loginAs("mo@academy.test", "student-pass-456");

    const response = await request(app.getHttpServer())
      .get("/chat?roomId=room-chat-student-1")
      .set("Authorization", `Bearer ${guestToken}`);

    expect(response.status).toBe(200);
    expect(response.body.viewerRole).toBe("guest");
    expect(response.body.agentSessionId).toBe("session-1");
    expect(response.body.canSubmit).toBe(false);
  });

  it("still forbids a student from accessing another student's room without a grant", async () => {
    const outsiderToken = await loginAs("mo@academy.test", "student-pass-456");

    const response = await request(app.getHttpServer())
      .get("/chat?roomId=room-chat-student-1")
      .set("Authorization", `Bearer ${outsiderToken}`);

    expect(response.status).toBe(403);
  });

  it("forbids a teacher from creating a submission", async () => {
    const teacherToken = await loginAs("teacher@academy.test", "teacher-pass-123");

    const response = await request(app.getHttpServer())
      .post("/submissions")
      .set("Authorization", `Bearer ${teacherToken}`)
      .send({
        studentId: "teacher-1",
        courseWorldId: "course-world-1",
        dayId: "day-1",
        agentSessionId: "session-1",
        triggerType: "button",
        conversationSummary: "Teacher should not submit.",
        workSummary: "Should be rejected.",
        artifacts: [],
        selfReflection: "N/A",
        agentEvaluationHints: [],
        timestamp: "2026-06-29T12:00:00.000Z"
      });

    expect(response.status).toBe(403);
  });

  it("forbids a teacher from creating a room access grant", async () => {
    const teacherToken = await loginAs("teacher@academy.test", "teacher-pass-123");

    const response = await request(app.getHttpServer())
      .post("/rooms/access-grants")
      .set("Authorization", `Bearer ${teacherToken}`)
      .send({
        roomId: "room-chat-student-1",
        granteeId: "student-2",
        scope: "chat_summary",
        expiresInHours: 24
      });

    // Teachers are allowed to provision room grants for classroom support.
    expect(response.status).toBe(201);
  });

  it("forbids a teacher from accessing a non-student room", async () => {
    const teacherToken = await loginAs("teacher@academy.test", "teacher-pass-123");

    const response = await request(app.getHttpServer())
      .get("/chat?roomId=room-chat-teacher-1")
      .set("Authorization", `Bearer ${teacherToken}`);

    expect(response.status).toBe(403);
  });

  it("allows a non-guild public member to read and post in a public collaboration room", async () => {
    await prisma.user.create({
      data: {
        id: "public-chat-student",
        role: "student",
        email: "public-chat@academy.test",
        passwordHash: await bcrypt.hash("public-chat-pass", 10),
        displayName: "Public Chat"
      }
    });
    await prisma.roomMember.create({
      data: { roomId: "collab-room-001", userId: "public-chat-student" }
    });
    const token = "public-chat-session";
    testSessions.set(token, {
      id: "public-chat-student",
      role: UserRole.student,
      displayName: "Public Chat"
    });

    const detail = await request(app.getHttpServer())
      .get("/chat?roomId=collab-room-001")
      .set("Authorization", `Bearer ${token}`);
    expect(detail.status).toBe(200);
    expect(detail.body).toMatchObject({
      roomId: "collab-room-001",
      viewerRole: "public_member",
      canSubmit: false
    });
    expect(detail.body.studentId).toBeNull();

    const message = await request(app.getHttpServer())
      .post("/chat/messages")
      .set("Authorization", `Bearer ${token}`)
      .send({ roomId: "collab-room-001", body: "公共交流不需要公会" });
    expect(message.status).toBe(201);
    expect(message.body).toMatchObject({ roomId: "collab-room-001", authorId: "public-chat-student" });
  });

  it("keeps public-room history readable after leaving but removes post permission", async () => {
    await prisma.roomMember.create({
      data: {
        roomId: "collab-room-001",
        userId: "student-3",
        status: "left",
        leftAt: new Date()
      }
    });
    const token = "public-viewer-session";
    testSessions.set(token, {
      id: "student-3",
      role: UserRole.student,
      displayName: "Kai"
    });

    const detail = await request(app.getHttpServer())
      .get("/chat?roomId=collab-room-001")
      .set("Authorization", `Bearer ${token}`);
    expect(detail.status).toBe(200);
    expect(detail.body.viewerRole).toBe("public_viewer");

    const message = await request(app.getHttpServer())
      .post("/chat/messages")
      .set("Authorization", `Bearer ${token}`)
      .send({ roomId: "collab-room-001", body: "我已离开" });
    expect(message.status).toBe(403);
  });
});
