import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException
} from "@nestjs/common";
import { UserRole } from "@prisma/client";
import type {
  ShowcaseLeaderboard,
  ShowcaseRatingInput,
  ShowcaseReviewablePayload
} from "contracts";
import { PrismaService } from "../../prisma/prisma.service";

const MIN_STUDENT_RATINGS = 3;
const MIN_TEACHER_RATINGS = 1;

export type ShowcaseActor = {
  id: string;
  role: UserRole;
};

@Injectable()
export class ShowcaseService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async getLeaderboard(dayId: string, actor: ShowcaseActor): Promise<ShowcaseLeaderboard> {
    await this.requireDay(dayId);
    const [works, confirmedDraw] = await Promise.all([
      this.findDayWorks(dayId),
      actor.role === UserRole.student
        ? this.findConfirmedDraw(dayId, actor.id)
        : Promise.resolve(null)
    ]);
    const entries = works
      .map((work) => this.toLeaderboardEntry(work))
      .sort((left, right) => {
        if (left.finalScore !== null && right.finalScore !== null) {
          return right.finalScore - left.finalScore || left.id.localeCompare(right.id);
        }
        if (left.finalScore !== null) return -1;
        if (right.finalScore !== null) return 1;
        return left.id.localeCompare(right.id);
      })
      .map((entry, index) => ({
        ...entry,
        rank: entry.finalScore === null ? null : index + 1
      }));
    const viewerWork = actor.role === UserRole.student
      ? entries.find((entry) => works.find((work) => work.id === entry.id)?.studentId === actor.id) ?? null
      : null;

    return {
      dayId,
      entries,
      viewerWork: viewerWork
        ? {
            id: viewerWork.id,
            projectTitle: viewerWork.projectTitle,
            projectUrl: viewerWork.projectUrl
          }
        : null,
      canSubmitWork: Boolean(confirmedDraw)
    };
  }

  async getReviewable(dayId: string, actor: ShowcaseActor): Promise<ShowcaseReviewablePayload> {
    await this.requireDay(dayId);
    const works = await this.prisma.websiteShowcaseWork.findMany({
      where: {
        dayId,
        ...(actor.role === UserRole.student ? { studentId: { not: actor.id } } : {})
      },
      include: {
        draw: { include: { option: true } },
        ratings: {
          where: { reviewerId: actor.id },
          select: { score: true, comment: true }
        }
      },
      orderBy: { updatedAt: "desc" }
    });

    return {
      dayId,
      entries: works.map((work) => ({
        id: work.id,
        projectTitle: this.projectTitle(work.draw),
        projectUrl: work.projectUrl,
        myRating: work.ratings[0]
          ? { score: work.ratings[0].score, comment: work.ratings[0].comment || undefined }
          : null
      }))
    };
  }

  async submitWork(dayId: string, actor: ShowcaseActor, projectUrl: string) {
    this.requireStudent(actor);
    await this.requireDay(dayId);
    const draw = await this.findConfirmedDraw(dayId, actor.id);
    if (!draw) {
      throw new BadRequestException("Confirm a website task before submitting a showcase URL");
    }
    const normalizedUrl = this.normalizeProjectUrl(projectUrl);
    const work = await this.prisma.websiteShowcaseWork.upsert({
      where: { dayId_studentId: { dayId, studentId: actor.id } },
      update: { drawId: draw.id, projectUrl: normalizedUrl },
      create: { dayId, studentId: actor.id, drawId: draw.id, projectUrl: normalizedUrl },
      include: { draw: { include: { option: true } } }
    });

    return {
      id: work.id,
      projectTitle: this.projectTitle(work.draw),
      projectUrl: work.projectUrl
    };
  }

  async rateWork(workId: string, actor: ShowcaseActor, input: ShowcaseRatingInput) {
    if (input.score < 1 || input.score > 5 || !Number.isInteger(input.score)) {
      throw new BadRequestException("Aesthetic score must be an integer from 1 to 5");
    }
    const work = await this.prisma.websiteShowcaseWork.findUnique({
      where: { id: workId },
      select: { id: true, studentId: true }
    });
    if (!work) throw new NotFoundException("Showcase work not found");
    if (work.studentId === actor.id) {
      throw new ForbiddenException("You cannot rate your own work");
    }

    const comment = input.comment?.trim() ?? "";
    if (comment.length > 300) {
      throw new BadRequestException("Anonymous comment must not exceed 300 characters");
    }
    const rating = await this.prisma.websiteShowcaseRating.upsert({
      where: { workId_reviewerId: { workId, reviewerId: actor.id } },
      update: { score: input.score, comment },
      create: { workId, reviewerId: actor.id, score: input.score, comment }
    });

    return {
      id: rating.id,
      score: rating.score,
      comment: rating.comment,
      updatedAt: rating.updatedAt.toISOString()
    };
  }

  private async findDayWorks(dayId: string) {
    return this.prisma.websiteShowcaseWork.findMany({
      where: { dayId },
      include: {
        student: { select: { displayName: true } },
        draw: { include: { option: true } },
        ratings: {
          include: { reviewer: { select: { role: true } } },
          orderBy: { createdAt: "desc" }
        }
      }
    });
  }

  private async findConfirmedDraw(dayId: string, studentId: string) {
    return this.prisma.websiteLotteryDraw.findFirst({
      where: { dayId, studentId, confirmation: 1 },
      include: { option: true }
    });
  }

  private toLeaderboardEntry(work: Awaited<ReturnType<ShowcaseService["findDayWorks"]>>[number]) {
    const studentRatings = work.ratings.filter((rating) => rating.reviewer.role === UserRole.student);
    const teacherRatings = work.ratings.filter((rating) => rating.reviewer.role === UserRole.teacher);
    const finalScore = studentRatings.length >= MIN_STUDENT_RATINGS && teacherRatings.length >= MIN_TEACHER_RATINGS
      ? this.toFinalScore(studentRatings.map((rating) => rating.score), teacherRatings.map((rating) => rating.score))
      : null;

    return {
      id: work.id,
      rank: null,
      studentName: work.student.displayName,
      projectTitle: this.projectTitle(work.draw),
      projectUrl: work.projectUrl,
      finalScore,
      studentRatingCount: studentRatings.length,
      teacherRatingCount: teacherRatings.length,
      comments: work.ratings
        .filter((rating) => Boolean(rating.comment.trim()))
        .slice(0, 3)
        .map((rating) => ({
          id: rating.id,
          score: rating.score,
          comment: rating.comment,
          createdAt: rating.createdAt.toISOString()
        }))
    };
  }

  private toFinalScore(studentScores: number[], teacherScores: number[]) {
    const studentAverage = this.average(studentScores);
    const teacherAverage = this.average(teacherScores);
    return Math.round((studentAverage * 0.5 + teacherAverage * 0.5) * 20 * 10) / 10;
  }

  private average(values: number[]) {
    return values.reduce((total, value) => total + value, 0) / values.length;
  }

  private projectTitle(draw: { customContent: string | null; option: { label: string } }) {
    return draw.customContent || draw.option.label;
  }

  private normalizeProjectUrl(projectUrl: string) {
    try {
      const parsed = new URL(projectUrl.trim());
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        throw new Error("Unsupported protocol");
      }
      return parsed.toString();
    } catch {
      throw new BadRequestException("A valid http or https project URL is required");
    }
  }

  private async requireDay(dayId: string) {
    const day = await this.prisma.questDay.findUnique({
      where: { id: dayId },
      select: { id: true }
    });
    if (!day) throw new NotFoundException("Quest day not found");
  }

  private requireStudent(actor: ShowcaseActor) {
    if (actor.role !== UserRole.student) {
      throw new ForbiddenException("Only students can submit showcase work");
    }
  }
}
