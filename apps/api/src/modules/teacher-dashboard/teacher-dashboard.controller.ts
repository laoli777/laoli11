import {
  BadRequestException,
  Controller,
  Get,
  Inject,
  Query,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from "@nestjs/swagger";
import { UserRole } from "@prisma/client";
import { AuthGuard } from "../auth/auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import { TeacherDashboardService } from "./teacher-dashboard.service";

@ApiTags("teacher")
@ApiBearerAuth()
@Controller("teacher")
@UseGuards(AuthGuard)
export class TeacherDashboardController {
  constructor(
    @Inject(TeacherDashboardService)
    private readonly dashboardService: TeacherDashboardService,
  ) {}

  @ApiOperation({
    summary: "获取老师教学指挥中心看板",
    description: "按真实班级学生聚合作业、评审、Agent、求助与关注状态",
  })
  @ApiQuery({ name: "dayId", required: true, type: String })
  @Get("dashboard")
  getDashboard(
    @Query("dayId") dayId: string | undefined,
    @CurrentUser() user: { id: string; role: UserRole },
  ) {
    if (!dayId?.trim()) {
      throw new BadRequestException("dayId is required");
    }
    return this.dashboardService.getDashboard(user, dayId.trim());
  }
}
