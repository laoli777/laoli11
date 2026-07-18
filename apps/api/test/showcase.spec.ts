import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { PrismaClient, UserRole } from "@prisma/client";
import * as bcrypt from "bcrypt";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module";
import { prepareTestDatabase } from "./support/test-database";

describe("website showcase", () => {
  let app: INestApplication;
  let prisma: PrismaClient;

  async function login(email: string, password: string) {
    const response = await request(app.getHttpServer())
      .post("/auth/login")
      .send({ email, password });
    expect(response.status).toBe(201);
    return response.body.token as string;
  }

  beforeAll(async () => {
    prisma = await prepareTestDatabase("showcase");
    await prisma.user.create({
      data: {
        id: "student-4",
        role: UserRole.student,
        email: "ruo@academy.test",
        displayName: "Ruo",
        passwordHash: await bcrypt.hash("student-pass-000", 10)
      }
    });
    await prisma.websiteLotteryDraw.deleteMany({ where: { dayId: "day-1" } });
    await prisma.websiteLotteryOption.deleteMany({ where: { dayId: "day-1" } });
    await prisma.websiteLotteryOption.create({
      data: {
        id: "showcase-option",
        dayId: "day-1",
        label: "个人作品集网站",
        description: "展示个人风格",
        createdById: "teacher-1",
        sortOrder: 1
      }
    });
    await prisma.websiteLotteryDraw.create({
      data: {
        id: "showcase-draw",
        dayId: "day-1",
        studentId: "student-1",
        optionId: "showcase-option",
        confirmation: 1,
        decidedAt: new Date()
      }
    });

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  it("submits a real URL, hides the author while rating, and ranks anonymous human scores", async () => {
    const [lin, mo, kai, ruo, teacher] = await Promise.all([
      login("lin@academy.test", "student-pass-123"),
      login("mo@academy.test", "student-pass-456"),
      login("kai@academy.test", "student-pass-789"),
      login("ruo@academy.test", "student-pass-000"),
      login("teacher@academy.test", "teacher-pass-123")
    ]);

    const submit = await request(app.getHttpServer())
      .post("/showcase/days/day-1/works")
      .set("Authorization", `Bearer ${lin}`)
      .send({ projectUrl: "https://example.com/lin-portfolio" });
    expect(submit.status).toBe(201);
    expect(submit.body).toMatchObject({ projectTitle: "个人作品集网站" });

    const reviewable = await request(app.getHttpServer())
      .get("/showcase/days/day-1/reviewable")
      .set("Authorization", `Bearer ${mo}`);
    expect(reviewable.status).toBe(200);
    expect(reviewable.body.entries).toEqual([
      expect.objectContaining({ id: submit.body.id, projectUrl: "https://example.com/lin-portfolio" })
    ]);
    expect(reviewable.body.entries[0]).not.toHaveProperty("studentName");

    const rate = (token: string, score: number, comment: string) => request(app.getHttpServer())
      .put(`/showcase/works/${submit.body.id}/rating`)
      .set("Authorization", `Bearer ${token}`)
      .send({ score, comment });
    await expect(rate(lin, 5, "不能给自己评分")).resolves.toMatchObject({ status: 403 });
    await expect(rate(mo, 5, "主视觉很有记忆点。" )).resolves.toMatchObject({ status: 200 });
    await expect(rate(kai, 4, "色彩统一。" )).resolves.toMatchObject({ status: 200 });
    await expect(rate(ruo, 3, "版式还可以更松一点。" )).resolves.toMatchObject({ status: 200 });
    await expect(rate(teacher, 5, "整体审美完成度很高。" )).resolves.toMatchObject({ status: 200 });

    const leaderboard = await request(app.getHttpServer())
      .get("/showcase/days/day-1")
      .set("Authorization", `Bearer ${lin}`);
    expect(leaderboard.status).toBe(200);
    expect(leaderboard.body).toMatchObject({
      viewerWork: { id: submit.body.id, projectUrl: "https://example.com/lin-portfolio" },
      entries: [expect.objectContaining({
        id: submit.body.id,
        rank: 1,
        studentName: "Lin",
        finalScore: 90,
        studentRatingCount: 3,
        teacherRatingCount: 1
      })]
    });
    expect(leaderboard.body.entries[0].comments[0]).not.toHaveProperty("reviewerName");
  });
});
