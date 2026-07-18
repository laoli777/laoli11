import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException
} from "@nestjs/common";
import { AgentConnectorStatus, Prisma, UserRole } from "@prisma/client";
import * as crypto from "crypto";
import { PrismaService } from "../../prisma/prisma.service";

const AGENT_ONLINE_WINDOW_MS = 75 * 1000;

export type LotteryActor = {
  id: string;
  role: UserRole;
};

export type LotteryOptionInput = {
  label: string;
  description?: string;
  isActive?: boolean;
  requiresCustomInput?: boolean;
  sortOrder?: number;
};

export type LotteryOptionUpdateInput = Partial<LotteryOptionInput>;

@Injectable()
export class WebsiteLotteryService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async getDayLottery(dayId: string, actor: LotteryActor) {
    await this.requireDay(dayId);
    const agentOnline = actor.role === UserRole.student
      ? await this.hasOnlineAgent(actor.id)
      : false;
    const options = await this.prisma.websiteLotteryOption.findMany({
      where: actor.role === UserRole.teacher ? { dayId } : { dayId, isActive: true },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }]
    });
    const drawnOptionIds = actor.role === UserRole.student
      ? new Set(
          (await this.prisma.websiteLotteryDraw.findMany({
            where: { dayId },
            select: { optionId: true }
          })).map((item) => item.optionId)
        )
      : new Set<string>();
    const draw = actor.role === UserRole.student
      ? await this.prisma.websiteLotteryDraw.findUnique({
          where: { dayId_studentId: { dayId, studentId: actor.id } },
          include: { option: true }
        })
      : null;

    return {
      dayId,
      agentOnline,
      options: options
        .filter((option) => !drawnOptionIds.has(option.id) || (draw && draw.option.id === option.id))
        .map((option) => this.toOption(option)),
      draw: draw ? this.toDraw(draw) : null
    };
  }

  async createOption(dayId: string, actor: LotteryActor, input: LotteryOptionInput) {
    this.requireTeacher(actor);
    await this.requireDay(dayId);
    const label = input.label.trim();
    if (!label) throw new BadRequestException("Lottery option label is required");
    const option = await this.prisma.websiteLotteryOption.create({
      data: {
        dayId,
        label,
        description: input.description?.trim() ?? "",
        isActive: input.isActive ?? true,
        requiresCustomInput: input.requiresCustomInput ?? false,
        sortOrder: input.sortOrder ?? 0,
        createdById: actor.id
      }
    });
    return this.toOption(option);
  }

  async updateOption(
    dayId: string,
    optionId: string,
    actor: LotteryActor,
    input: LotteryOptionUpdateInput
  ) {
    this.requireTeacher(actor);
    const existing = await this.prisma.websiteLotteryOption.findFirst({
      where: { id: optionId, dayId }
    });
    if (!existing) {
      throw new NotFoundException("Lottery option not found");
    }
    if (input.label !== undefined && !input.label.trim()) {
      throw new BadRequestException("Lottery option label is required");
    }

    const option = await this.prisma.websiteLotteryOption.update({
      where: { id: optionId },
      data: {
        ...(input.label !== undefined ? { label: input.label.trim() } : {}),
        ...(input.description !== undefined ? { description: input.description.trim() } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.requiresCustomInput !== undefined ? { requiresCustomInput: input.requiresCustomInput } : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {})
      }
    });
    return this.toOption(option);
  }

  async deleteOption(dayId: string, optionId: string, actor: LotteryActor) {
    this.requireTeacher(actor);
    const existing = await this.prisma.websiteLotteryOption.findFirst({
      where: { id: optionId, dayId },
      select: { id: true }
    });
    if (!existing) {
      throw new NotFoundException("Lottery option not found");
    }

    const drawCount = await this.prisma.websiteLotteryDraw.count({
      where: { optionId }
    });
    if (drawCount > 0) {
      throw new ConflictException("Lottery option already has draw records; disable it instead");
    }
    await this.prisma.websiteLotteryOption.delete({ where: { id: optionId } });
    return { id: optionId, deleted: true };
  }

  async draw(dayId: string, actor: LotteryActor) {
    if (actor.role !== UserRole.student) {
      throw new ForbiddenException("Only students can draw a website topic");
    }
    await this.requireOnlineAgent(actor.id);
    await this.requireDay(dayId);
    const existing = await this.prisma.websiteLotteryDraw.findUnique({
      where: { dayId_studentId: { dayId, studentId: actor.id } },
      include: { option: true }
    });
    if (existing && existing.confirmation !== 0) {
      return { alreadyDrawn: true, draw: this.toDraw(existing) };
    }

    const availableOptions = await this.getAvailableOptions(dayId);
    if (availableOptions.length === 0) {
      throw new BadRequestException("No remaining website lottery options for this day");
    }

    while (availableOptions.length > 0) {
      const selected = availableOptions[crypto.randomInt(0, availableOptions.length)];
      try {
        const draw = existing
          ? await this.prisma.websiteLotteryDraw.update({
              where: { id: existing.id },
              data: {
                optionId: selected.id,
                drawnAt: new Date(),
                confirmation: null,
                customContent: null,
                decidedAt: null
              },
              include: { option: true }
            })
          : await this.prisma.websiteLotteryDraw.create({
              data: { dayId, studentId: actor.id, optionId: selected.id, confirmation: null },
              include: { option: true }
            });
        return { alreadyDrawn: false, draw: this.toDraw(draw) };
      } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") {
          throw error;
        }
        if (existing) {
          const selectedIndex = availableOptions.findIndex((option) => option.id === selected.id);
          if (selectedIndex >= 0) availableOptions.splice(selectedIndex, 1);
          continue;
        }
        const concurrentDraw = await this.prisma.websiteLotteryDraw.findUnique({
          where: { dayId_studentId: { dayId, studentId: actor.id } },
          include: { option: true }
        });
        if (concurrentDraw) {
          return { alreadyDrawn: true, draw: this.toDraw(concurrentDraw) };
        }
        const selectedIndex = availableOptions.findIndex((option) => option.id === selected.id);
        if (selectedIndex >= 0) {
          availableOptions.splice(selectedIndex, 1);
        }
      }
    }
    throw new BadRequestException("No remaining website lottery options for this day");
  }

  async confirmDraw(
    drawId: string,
    actor: LotteryActor,
    input: { confirmation: 0 | 1; customContent?: string; customSelection?: boolean }
  ) {
    if (actor.role !== UserRole.student) {
      throw new ForbiddenException("Only students can confirm a website lottery draw");
    }
    const draw = await this.prisma.websiteLotteryDraw.findFirst({
      where: { id: drawId, studentId: actor.id },
      include: { option: true }
    });
    if (!draw) throw new NotFoundException("Website lottery draw not found");

    const customContent = input.customContent?.trim() || null;
    const usesCustomContent = draw.option.requiresCustomInput || input.customSelection === true;
    if (input.confirmation === 1 && usesCustomContent && !customContent) {
      throw new BadRequestException("Custom content is required for this website lottery option");
    }
    if (input.confirmation === 1 && !usesCustomContent && customContent) {
      throw new BadRequestException("Custom content is only allowed for custom website lottery options");
    }
    if (draw.confirmation !== null) {
      if (
        draw.confirmation === input.confirmation &&
        (input.confirmation === 0 || draw.customContent === customContent)
      ) {
        return this.toDraw(draw);
      }
      throw new ConflictException("Website lottery draw has already been decided");
    }

    const updated = await this.prisma.websiteLotteryDraw.update({
      where: { id: draw.id },
      data: {
        confirmation: input.confirmation,
        customContent: input.confirmation === 1 ? customContent : null,
        decidedAt: new Date()
      },
      include: { option: true }
    });
    return this.toDraw(updated);
  }

  async listResults(dayId: string, actor: LotteryActor) {
    this.requireTeacher(actor);
    await this.requireDay(dayId);
    const draws = await this.prisma.websiteLotteryDraw.findMany({
      where: { dayId, confirmation: { not: null } },
      include: {
        option: true,
        student: { select: { displayName: true } }
      },
      orderBy: [{ decidedAt: "desc" }, { drawnAt: "desc" }]
    });
    return {
      dayId,
      items: draws.map((draw) => this.toTeacherResult(draw))
    };
  }

  private async requireDay(dayId: string) {
    const day = await this.prisma.questDay.findUnique({
      where: { id: dayId },
      select: { id: true }
    });
    if (!day) throw new NotFoundException("Quest day not found");
  }

  private async hasOnlineAgent(studentId: string) {
    const connector = await this.prisma.agentConnector.findFirst({
      where: {
        studentId,
        status: AgentConnectorStatus.online,
        lastSeenAt: {
          gt: new Date(Date.now() - AGENT_ONLINE_WINDOW_MS)
        }
      },
      select: { id: true }
    });
    return connector !== null;
  }

  private async requireOnlineAgent(studentId: string) {
    if (!(await this.hasOnlineAgent(studentId))) {
      throw new ForbiddenException("An online Agent is required to draw a website topic");
    }
  }

  private async getAvailableOptions(dayId: string, excludedOptionIds: string[] = []) {
    const drawnOptionIds = new Set(
      (await this.prisma.websiteLotteryDraw.findMany({
        where: { dayId },
        select: { optionId: true }
      })).map((item) => item.optionId)
    );
    const blockedOptionIds = new Set([...drawnOptionIds, ...excludedOptionIds]);
    return this.prisma.websiteLotteryOption.findMany({
      where: { dayId, isActive: true, id: { notIn: [...blockedOptionIds] } },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }]
    });
  }

  private requireTeacher(actor: LotteryActor) {
    if (actor.role !== UserRole.teacher) {
      throw new ForbiddenException("Only teachers can manage website lottery options");
    }
  }

  private toOption(option: {
    id: string;
    dayId: string;
    label: string;
    description: string;
    isActive: boolean;
    requiresCustomInput?: boolean;
    sortOrder: number;
  }) {
    return {
      id: option.id,
      dayId: option.dayId,
      label: option.label,
      description: option.description,
      isActive: option.isActive,
      requiresCustomInput: option.requiresCustomInput ?? false,
      sortOrder: option.sortOrder
    };
  }

  private toDraw(draw: {
    id: string;
    dayId: string;
    studentId: string;
    drawnAt: Date;
    confirmation?: number | null;
    customContent?: string | null;
    decidedAt?: Date | null;
    option: { id: string; dayId: string; label: string; description: string; isActive: boolean; requiresCustomInput?: boolean; sortOrder: number };
  }) {
    return {
      id: draw.id,
      dayId: draw.dayId,
      studentId: draw.studentId,
      drawnAt: draw.drawnAt.toISOString(),
      confirmation: draw.confirmation === 0 || draw.confirmation === 1 ? draw.confirmation : null,
      customContent: draw.customContent ?? null,
      decidedAt: draw.decidedAt?.toISOString() ?? null,
      option: this.toOption(draw.option)
    };
  }

  private toTeacherResult(draw: {
    id: string;
    dayId: string;
    studentId: string;
    drawnAt: Date;
    confirmation: number | null;
    customContent: string | null;
    decidedAt: Date | null;
    student: { displayName: string };
    option: { id: string; dayId: string; label: string; description: string; isActive: boolean; requiresCustomInput?: boolean; sortOrder: number };
  }) {
    return {
      drawId: draw.id,
      dayId: draw.dayId,
      studentId: draw.studentId,
      studentName: draw.student.displayName,
      confirmation: draw.confirmation === 1 ? 1 as const : 0 as const,
      customContent: draw.customContent,
      decidedAt: (draw.decidedAt ?? draw.drawnAt).toISOString(),
      option: this.toOption(draw.option)
    };
  }
}
