import { Prisma, UserRole } from "@prisma/client";

/**
 * Shared definition of a real classroom student.
 * Virtual NPC users deliberately have no cohort and must never affect class metrics.
 */
export const REAL_STUDENT_WHERE: Prisma.UserWhereInput = {
  role: UserRole.student,
  cohort: { is: { isActive: true } },
  NOT: { id: { startsWith: "npc:" } },
};
