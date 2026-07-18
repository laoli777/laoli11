import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  AgentConnectorStatus,
  AgentTaskStatus,
  HelpRequestCategory,
  HelpRequestStatus,
  ReviewDecision,
  ReviewStatus,
  UserRole,
} from "@prisma/client";
import type {
  TeacherDashboard,
  TeacherDashboardAttentionReason,
  TeacherDashboardAttentionSeverity,
} from "contracts";
import { PrismaService } from "../../prisma/prisma.service";
import { REAL_STUDENT_WHERE } from "../students/real-student-scope";

const CONNECTOR_ONLINE_WINDOW_MS = 75_000;

type DashboardActor = { id: string; role: UserRole };
type AttentionState = {
  severity: TeacherDashboardAttentionSeverity;
  reasons: Set<TeacherDashboardAttentionReason>;
};

@Injectable()
export class TeacherDashboardService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async getDashboard(actor: DashboardActor, dayId: string): Promise<TeacherDashboard> {
    if (actor.role !== UserRole.teacher) {
      throw new ForbiddenException("Teacher access required");
    }

    const now = new Date();
    const todayStart = new Date(now);
    todayStart.setHours(0, 0, 0, 0);
    const connectorCutoff = new Date(now.getTime() - CONNECTOR_ONLINE_WINDOW_MS);

    const [day, students, classroomSession] = await Promise.all([
      this.prisma.questDay.findUnique({
        where: { id: dayId },
        select: {
          id: true,
          title: true,
          courseWorldId: true,
          dueAt: true,
        },
      }),
      this.prisma.user.findMany({
        where: REAL_STUDENT_WHERE,
        orderBy: [{ displayName: "asc" }, { id: "asc" }],
        select: {
          id: true,
          displayName: true,
          cohort: { select: { id: true, name: true } },
        },
      }),
      this.prisma.classroomSession.findFirst({
        where: {
          teacherId: actor.id,
          dayId,
          status: { not: "completed" },
        },
        orderBy: { createdAt: "desc" },
        select: { id: true },
      }),
    ]);

    if (!day) throw new NotFoundException(`Quest day not found: ${dayId}`);

    const studentIds = students.map((student) => student.id);
    const [submissions, connectors, tasks, activeReviews, reviewedToday, flagged, helpRequests] =
      await Promise.all([
        this.prisma.agentSubmission.findMany({
          where: { dayId, studentId: { in: studentIds } },
          orderBy: [{ submittedAt: "desc" }, { id: "desc" }],
          select: {
            id: true,
            studentId: true,
            submittedAt: true,
            reviewResult: {
              select: {
                status: true,
                aiReviewedAt: true,
                decidedAt: true,
              },
            },
          },
        }),
        this.prisma.agentConnector.findMany({
          where: {
            studentId: { in: studentIds },
            status: { not: AgentConnectorStatus.revoked },
          },
          orderBy: [{ lastSeenAt: "desc" }, { id: "desc" }],
          select: { studentId: true, status: true, lastSeenAt: true },
        }),
        this.prisma.agentTask.findMany({
          where: { dayId, studentId: { in: studentIds } },
          orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
          select: {
            studentId: true,
            status: true,
            completedAt: true,
            updatedAt: true,
          },
        }),
        this.prisma.reviewResult.findMany({
          where: {
            submission: { studentId: { in: studentIds } },
            status: {
              in: [
                ReviewStatus.queued,
                ReviewStatus.ai_reviewed,
                ReviewStatus.needs_teacher,
              ],
            },
          },
          select: {
            status: true,
            submission: { select: { studentId: true } },
          },
        }),
        this.prisma.reviewResult.count({
          where: {
            submission: { studentId: { in: studentIds } },
            status: ReviewStatus.teacher_decided,
            decidedAt: { gte: todayStart },
          },
        }),
        this.prisma.reviewResult.count({
          where: {
            submission: { studentId: { in: studentIds } },
            OR: [
              { status: ReviewStatus.needs_teacher },
              {
                status: ReviewStatus.teacher_decided,
                decision: { in: [ReviewDecision.adjust, ReviewDecision.reject] },
              },
            ],
          },
        }),
        classroomSession
          ? this.prisma.helpRequest.findMany({
              where: { sessionId: classroomSession.id, studentId: { in: studentIds } },
              orderBy: [{ createdAt: "asc" }, { id: "asc" }],
              select: {
                studentId: true,
                category: true,
                status: true,
                resolvedAt: true,
              },
            })
          : Promise.resolve([]),
      ]);

    const latestSubmissionByStudent = firstByStudent(submissions);
    const latestConnectorByStudent = firstByStudent(connectors);
    const latestTaskByStudent = firstByStudent(tasks);
    const attentionByStudent = new Map<string, AttentionState>();

    for (const review of activeReviews) {
      if (review.status === ReviewStatus.needs_teacher) {
        addAttention(
          attentionByStudent,
          review.submission.studentId,
          "review_needs_teacher",
          "warning",
        );
      }
    }

    for (const request of helpRequests) {
      if (
        request.status !== HelpRequestStatus.open
        && request.status !== HelpRequestStatus.claimed
      ) continue;
      const blocked = request.category === HelpRequestCategory.blocked
        || request.category === HelpRequestCategory.environment;
      addAttention(
        attentionByStudent,
        request.studentId,
        blocked ? "help_blocked" : "help_requested",
        blocked ? "critical" : "warning",
      );
    }

    for (const student of students) {
      const task = latestTaskByStudent.get(student.id);
      if (task?.status === AgentTaskStatus.needs_teacher) {
        addAttention(attentionByStudent, student.id, "agent_needs_teacher", "critical");
      } else if (task?.status === AgentTaskStatus.failed) {
        addAttention(attentionByStudent, student.id, "agent_failed", "warning");
      }
      if (day.dueAt && day.dueAt < now && !latestSubmissionByStudent.has(student.id)) {
        addAttention(attentionByStudent, student.id, "overdue_not_submitted", "warning");
      }
    }

    const progressByStudent = new Map<
      string,
      "not_started" | "submitted" | "reviewed"
    >();
    for (const student of students) {
      const submission = latestSubmissionByStudent.get(student.id);
      const reviewed = submission?.reviewResult?.status === ReviewStatus.ai_reviewed
        || submission?.reviewResult?.status === ReviewStatus.teacher_decided;
      progressByStudent.set(
        student.id,
        !submission ? "not_started" : reviewed ? "reviewed" : "submitted",
      );
    }

    const progress = {
      total: students.length,
      notStarted: countValues(progressByStudent, "not_started"),
      submitted: countValues(progressByStudent, "submitted"),
      reviewed: countValues(progressByStudent, "reviewed"),
      completionRate: students.length === 0
        ? 0
        : Math.round((countValues(progressByStudent, "reviewed") / students.length) * 100),
    };

    const taskCounts = {
      queued: tasks.filter((task) =>
        task.status === AgentTaskStatus.blocked
        || task.status === AgentTaskStatus.queued
        || task.status === AgentTaskStatus.leased
      ).length,
      running: tasks.filter((task) => task.status === AgentTaskStatus.running).length,
      completedToday: tasks.filter(
        (task) => task.status === AgentTaskStatus.completed
          && task.completedAt
          && task.completedAt >= todayStart,
      ).length,
      failed: tasks.filter((task) => task.status === AgentTaskStatus.failed).length,
      needsTeacher: tasks.filter((task) => task.status === AgentTaskStatus.needs_teacher).length,
    };

    let notConnected = 0;
    let offline = 0;
    let online = 0;
    let working = 0;
    const studentRows = students.map((student) => {
      const connector = latestConnectorByStudent.get(student.id);
      const task = latestTaskByStudent.get(student.id);
      const connectorStatus = !connector
        ? "not_connected" as const
        : connector.status === AgentConnectorStatus.online && connector.lastSeenAt > connectorCutoff
          ? "online" as const
          : "offline" as const;
      const isWorking = connectorStatus === "online"
        && task?.status === AgentTaskStatus.running;
      if (connectorStatus === "not_connected") notConnected += 1;
      else if (connectorStatus === "offline") offline += 1;
      else if (isWorking) working += 1;
      else online += 1;

      const attention = attentionByStudent.get(student.id);
      return {
        studentId: student.id,
        displayName: student.displayName,
        cohortName: student.cohort?.name ?? "未分班",
        progressStatus: progressByStudent.get(student.id) ?? "not_started",
        connectorStatus,
        agentTaskStatus: task?.status ?? null,
        attentionSeverity: attention?.severity ?? null,
        attentionReasons: attention ? [...attention.reasons] : [],
      };
    });

    const attention = students.flatMap((student) => {
      const state = attentionByStudent.get(student.id);
      return state
        ? [{
            studentId: student.id,
            displayName: student.displayName,
            severity: state.severity,
            reasons: [...state.reasons],
          }]
        : [];
    }).sort((left, right) => {
      if (left.severity !== right.severity) return left.severity === "critical" ? -1 : 1;
      return left.displayName.localeCompare(right.displayName, "zh-CN");
    });

    const queuedReviews = activeReviews.filter(
      (review) => review.status === ReviewStatus.queued,
    ).length;
    const pendingTeacherDecision = activeReviews.filter(
      (review) => review.status === ReviewStatus.ai_reviewed,
    ).length;
    const needsTeacherReviews = activeReviews.filter(
      (review) => review.status === ReviewStatus.needs_teacher,
    ).length;
    const openHelpRequests = helpRequests.filter(
      (request) => request.status === HelpRequestStatus.open,
    ).length;

    const cohorts = [...new Map(students.flatMap((student) =>
      student.cohort ? [[student.cohort.id, student.cohort] as const] : [],
    )).values()].sort((left, right) => left.name.localeCompare(right.name, "zh-CN"));

    return {
      generatedAt: now.toISOString(),
      scope: {
        courseWorldId: day.courseWorldId,
        dayId: day.id,
        dayTitle: day.title,
        cohorts,
      },
      summary: {
        totalStudents: students.length,
        onlineAgents: online + working,
        completionRate: progress.completionRate,
        pendingReviews: activeReviews.length,
        openHelpRequests,
        attentionCount: attention.length,
      },
      progress,
      reviews: {
        queued: queuedReviews,
        pendingTeacherDecision,
        needsTeacher: needsTeacherReviews,
        reviewedToday,
        flagged,
      },
      agents: {
        notConnected,
        offline,
        online,
        working,
        tasks: taskCounts,
      },
      help: {
        open: openHelpRequests,
        claimed: helpRequests.filter(
          (request) => request.status === HelpRequestStatus.claimed,
        ).length,
        resolvedToday: helpRequests.filter(
          (request) => request.status === HelpRequestStatus.resolved
            && request.resolvedAt
            && request.resolvedAt >= todayStart,
        ).length,
        byCategory: {
          blocked: countHelpCategory(helpRequests, HelpRequestCategory.blocked),
          environment: countHelpCategory(helpRequests, HelpRequestCategory.environment),
          question: countHelpCategory(helpRequests, HelpRequestCategory.question),
          review: countHelpCategory(helpRequests, HelpRequestCategory.review),
          other: countHelpCategory(helpRequests, HelpRequestCategory.other),
        },
      },
      attention,
      students: studentRows,
    };
  }
}

function firstByStudent<T extends { studentId: string }>(items: T[]) {
  const result = new Map<string, T>();
  for (const item of items) {
    if (!result.has(item.studentId)) result.set(item.studentId, item);
  }
  return result;
}

function countValues<T>(values: Map<string, T>, expected: T) {
  return [...values.values()].filter((value) => value === expected).length;
}

function addAttention(
  attention: Map<string, AttentionState>,
  studentId: string,
  reason: TeacherDashboardAttentionReason,
  severity: TeacherDashboardAttentionSeverity,
) {
  const current = attention.get(studentId);
  if (!current) {
    attention.set(studentId, { severity, reasons: new Set([reason]) });
    return;
  }
  current.reasons.add(reason);
  if (severity === "critical") current.severity = "critical";
}

function countHelpCategory(
  requests: Array<{ category: HelpRequestCategory }>,
  category: HelpRequestCategory,
) {
  return requests.filter((request) => request.category === category).length;
}
