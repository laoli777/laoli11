import type { AgentAvatar, QuestSummary, ReviewQueuePayload } from "../../lib/api-client";

export type OfficeDataState = "live" | "degraded";

export type OfficeReviewMetrics = Pick<
  ReviewQueuePayload["summary"],
  "pendingCount" | "queuedCount" | "reviewedToday" | "flaggedCount"
>;

export type OfficeZoneRuntimeSnapshot = {
  dataState: OfficeDataState;
  currentDay: number;
  onlineCount: number;
  openTaskCount: number;
  completedTaskCount: number;
  workstation: {
    connected: boolean;
    status: AgentAvatar["status"] | "not_connected";
    activitySummary: string | null;
    movementLocked: boolean;
  };
  collaboration: {
    participantCount: number;
    activeCount: number;
  };
  review: {
    roomCount: number;
    activeCount: number;
    teacherMetrics: OfficeReviewMetrics | null;
  };
};

export const EMPTY_OFFICE_ZONE_RUNTIME: OfficeZoneRuntimeSnapshot = {
  dataState: "degraded",
  currentDay: 1,
  onlineCount: 0,
  openTaskCount: 0,
  completedTaskCount: 0,
  workstation: {
    connected: false,
    status: "not_connected",
    activitySummary: null,
    movementLocked: false,
  },
  collaboration: {
    participantCount: 0,
    activeCount: 0,
  },
  review: {
    roomCount: 0,
    activeCount: 0,
    teacherMetrics: null,
  },
};

type BuildOfficeZoneRuntimeInput = {
  currentDay: number;
  avatars: AgentAvatar[];
  quests: QuestSummary[];
  controlledStudentId?: string | null;
  dataState?: OfficeDataState;
  teacherReviewMetrics?: OfficeReviewMetrics | null;
};

export function buildOfficeZoneRuntimeSnapshot({
  currentDay,
  avatars,
  quests,
  controlledStudentId,
  dataState = "live",
  teacherReviewMetrics = null,
}: BuildOfficeZoneRuntimeInput): OfficeZoneRuntimeSnapshot {
  const onlineAvatars = avatars.filter((avatar) => avatar.status !== "offline");
  const onlineCount = new Set(onlineAvatars.map((avatar) => avatar.studentId)).size;
  const ownAvatar = controlledStudentId
    ? avatars.find((avatar) => avatar.studentId === controlledStudentId)
    : undefined;
  const connected = Boolean(
    ownAvatar
    && ownAvatar.status !== "offline"
    && ownAvatar.agentRole
    && ownAvatar.visualRole,
  );
  const collaboration = onlineAvatars.filter(
    (avatar) => avatar.currentZone === "collab-room",
  );
  const reviewRoom = onlineAvatars.filter(
    (avatar) => avatar.currentZone === "review-station",
  );

  return {
    dataState,
    currentDay: Number.isFinite(currentDay)
      ? Math.max(1, Math.trunc(currentDay))
      : 1,
    onlineCount,
    openTaskCount: quests.filter((quest) => quest.status === "open").length,
    completedTaskCount: quests.filter((quest) => quest.status === "completed").length,
    workstation: {
      connected,
      status: connected ? ownAvatar!.status : "not_connected",
      activitySummary: connected && ownAvatar!.activitySummary
        ? ownAvatar!.activitySummary
        : null,
      movementLocked: Boolean(connected && ownAvatar!.movementLocked),
    },
    collaboration: {
      participantCount: collaboration.length,
      activeCount: collaboration.filter(
        (avatar) => avatar.status === "working" || avatar.status === "reviewing",
      ).length,
    },
    review: {
      roomCount: reviewRoom.length,
      activeCount: onlineAvatars.filter((avatar) => avatar.status === "reviewing").length,
      teacherMetrics: teacherReviewMetrics,
    },
  };
}

export function buildWorkstationRuntimeRows(snapshot: OfficeZoneRuntimeSnapshot) {
  const status = snapshot.workstation.status;
  return [
    { label: "Connected", value: snapshot.workstation.connected ? "1" : "0", tone: "green" },
    { label: "Working", value: status === "working" ? "1" : "0", tone: "blue" },
    { label: "Review", value: status === "reviewing" ? "1" : "0", tone: "amber" },
    { label: "Move lock", value: snapshot.workstation.movementLocked ? "1" : "0", tone: "red" },
  ] as const;
}

export function buildReviewRuntimeCards(snapshot: OfficeZoneRuntimeSnapshot) {
  if (snapshot.dataState === "degraded") {
    return [
      { key: "active", value: "!", label: "IN REVIEW", tone: "amber" },
      { key: "room", value: "!", label: "IN ROOM", tone: "amber" },
      { key: "queue", value: "--", label: "AI QUEUE", tone: "slate" },
      { key: "flagged", value: "--", label: "FLAGGED", tone: "slate" },
    ] as const;
  }

  const teacherMetrics = snapshot.review.teacherMetrics;
  if (teacherMetrics) {
    return [
      { key: "queue", value: String(teacherMetrics.queuedCount), label: "AI QUEUE", tone: "blue" },
      { key: "pending", value: String(teacherMetrics.pendingCount), label: "PENDING", tone: "amber" },
      { key: "reviewed", value: String(teacherMetrics.reviewedToday), label: "REVIEWED", tone: "green" },
      { key: "flagged", value: String(teacherMetrics.flaggedCount), label: "FLAGGED", tone: "red" },
    ] as const;
  }

  return [
    { key: "active", value: String(snapshot.review.activeCount), label: "IN REVIEW", tone: "blue" },
    { key: "room", value: String(snapshot.review.roomCount), label: "IN ROOM", tone: "green" },
    { key: "queue", value: "--", label: "AI QUEUE", tone: "slate" },
    { key: "decision", value: "--", label: "TEACHER", tone: "slate" },
  ] as const;
}
