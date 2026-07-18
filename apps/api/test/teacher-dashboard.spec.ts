import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import {
  AgentConnectorStatus,
  AgentTaskStatus,
  PrismaClient,
  ReviewStatus,
  UserRole,
} from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("../src/modules/memory/llm/ark-adapter", () => ({
  isArkConfigured: () => false,
  scoreImportance: vi.fn(async () => 5),
  generateReflections: vi.fn(async () => []),
  chat: vi.fn(async () => ""),
  chatMultimodal: vi.fn(async () => ""),
}));
import { AppModule } from "../src/app.module";
import { ReviewQueueService } from "../src/modules/queue/review.queue";
import { prepareTestDatabase } from "./support/test-database";

describe("teacher dashboard", () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let teacherToken: string;
  let studentToken: string;

  beforeAll(async () => {
    prisma = await prepareTestDatabase("teacher-dashboard");
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ReviewQueueService)
      .useValue({
        enqueue: async (submissionId: string) => ({
          jobId: `review-${submissionId}`,
          status: "queued" as const,
        }),
      })
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();

    teacherToken = await login("teacher@academy.test", "teacher-pass-123");
    studentToken = await login("lin@academy.test", "student-pass-123");

    await prisma.user.create({
      data: {
        id: "npc:dashboard-test",
        role: UserRole.student,
        email: "npc-dashboard-test@npc.local",
        passwordHash: "virtual-user",
        displayName: "虚拟 NPC",
        isOnline: true,
      },
    });
    await prisma.reviewResult.update({
      where: { submissionId: "sub-2" },
      data: {
        status: ReviewStatus.needs_teacher,
        decision: null,
        finalScore: null,
        reviewerId: null,
        decidedAt: null,
      },
    });
    const now = new Date();
    await prisma.agentConnector.createMany({
      data: [
        {
          id: "dashboard-connector-online",
          studentId: "student-1",
          agentSessionId: "session-1",
          provider: "codex-cli",
          clientName: "Lin Mac",
          tokenHash: "dashboard-online-token",
          status: AgentConnectorStatus.online,
          capabilities: ["provider-process"],
          connectedAt: now,
          lastSeenAt: now,
        },
        {
          id: "dashboard-connector-offline",
          studentId: "student-2",
          agentSessionId: "session-2",
          provider: "codex-cli",
          clientName: "Mo Mac",
          tokenHash: "dashboard-offline-token",
          status: AgentConnectorStatus.offline,
          capabilities: ["provider-process"],
          connectedAt: new Date(now.getTime() - 300_000),
          lastSeenAt: new Date(now.getTime() - 300_000),
        },
      ],
    });
    await prisma.agentTask.createMany({
      data: [
        {
          runId: "dashboard-task-needs-teacher",
          dayId: "day-1",
          courseWorldId: "course-world-1",
          studentId: "student-1",
          provider: "codex-cli",
          status: AgentTaskStatus.needs_teacher,
          payload: { instruction: "请老师处理" },
        },
        {
          runId: "dashboard-task-running",
          dayId: "day-1",
          courseWorldId: "course-world-1",
          studentId: "student-2",
          provider: "codex-cli",
          status: AgentTaskStatus.running,
          payload: { instruction: "执行任务" },
          startedAt: now,
        },
        {
          runId: "dashboard-task-failed",
          dayId: "day-1",
          courseWorldId: "course-world-1",
          studentId: "student-3",
          provider: "codex-cli",
          status: AgentTaskStatus.failed,
          payload: { instruction: "失败任务" },
          failedAt: now,
          failureReason: "test failure",
        },
      ],
    });
    await prisma.helpRequest.create({
      data: {
        sessionId: "classroom-session-1",
        studentId: "student-1",
        category: "blocked",
        message: "环境阻塞，无法继续",
        status: "open",
      },
    });
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  async function login(email: string, password: string) {
    const response = await request(app.getHttpServer())
      .post("/auth/login")
      .send({ email, password });
    expect(response.status).toBe(201);
    return response.body.token as string;
  }

  it("requires authentication", async () => {
    const response = await request(app.getHttpServer())
      .get("/teacher/dashboard?dayId=day-1");
    expect(response.status).toBe(401);
  });

  it("rejects student access", async () => {
    const response = await request(app.getHttpServer())
      .get("/teacher/dashboard?dayId=day-1")
      .set("Authorization", `Bearer ${studentToken}`);
    expect(response.status).toBe(403);
  });

  it("aggregates real class truth and excludes virtual NPC users", async () => {
    const response = await request(app.getHttpServer())
      .get("/teacher/dashboard?dayId=day-1")
      .set("Authorization", `Bearer ${teacherToken}`);

    expect(response.status).toBe(200);
    expect(response.body.summary).toMatchObject({
      totalStudents: 3,
      onlineAgents: 1,
      completionRate: 33,
      pendingReviews: 3,
      openHelpRequests: 1,
      attentionCount: 3,
    });
    expect(response.body.progress).toMatchObject({
      total: 3,
      notStarted: 0,
      submitted: 2,
      reviewed: 1,
      completionRate: 33,
    });
    expect(response.body.reviews).toMatchObject({
      queued: 1,
      pendingTeacherDecision: 1,
      needsTeacher: 1,
    });
    expect(response.body.agents).toMatchObject({
      notConnected: 1,
      offline: 1,
      online: 1,
      working: 0,
      tasks: expect.objectContaining({ running: 1, failed: 1, needsTeacher: 1 }),
    });
    expect(response.body.students).toHaveLength(3);
    expect(response.body.students.map((student: { studentId: string }) => student.studentId))
      .not.toContain("npc:dashboard-test");

    const lin = response.body.attention.find(
      (item: { studentId: string }) => item.studentId === "student-1",
    );
    expect(lin).toMatchObject({ severity: "critical" });
    expect(lin.reasons).toEqual(
      expect.arrayContaining(["help_blocked", "agent_needs_teacher"]),
    );
    expect(new Set(lin.reasons).size).toBe(lin.reasons.length);
  });

  it("uses the same real-student scope for quest progress and learning insight", async () => {
    const [progress, insight] = await Promise.all([
      request(app.getHttpServer())
        .get("/quests/progress")
        .set("Authorization", `Bearer ${teacherToken}`),
      request(app.getHttpServer())
        .get("/learning-insights/class")
        .set("Authorization", `Bearer ${teacherToken}`),
    ]);

    expect(progress.status).toBe(200);
    expect(progress.body.find((item: { dayId: string }) => item.dayId === "day-1").summary.total)
      .toBe(3);
    expect(insight.status).toBe(200);
    expect(insight.body.classProgress).toContain("当前有3名学习者");
  });
});
