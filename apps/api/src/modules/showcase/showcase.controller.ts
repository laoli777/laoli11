import { Body, Controller, Get, Inject, Param, Post, Put, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { IsInt, IsOptional, IsString, IsUrl, Max, MaxLength, Min } from "class-validator";
import { UserRole } from "@prisma/client";
import { AuthGuard } from "../auth/auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import { ShowcaseService } from "./showcase.service";

class SubmitShowcaseWorkDto {
  @IsString()
  @IsUrl({ require_protocol: true, protocols: ["http", "https"] })
  @MaxLength(500)
  projectUrl!: string;
}

class RateShowcaseWorkDto {
  @IsInt()
  @Min(1)
  @Max(5)
  score!: number;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  comment?: string;
}

type ShowcaseUser = { id: string; role: UserRole };

@ApiTags("showcase")
@ApiBearerAuth()
@Controller("showcase")
@UseGuards(AuthGuard)
export class ShowcaseController {
  constructor(@Inject(ShowcaseService) private readonly service: ShowcaseService) {}

  @Get("days/:dayId")
  @ApiOperation({ summary: "读取作品排行榜与自己的作品链接" })
  getLeaderboard(@Param("dayId") dayId: string, @CurrentUser() user: ShowcaseUser) {
    return this.service.getLeaderboard(dayId, user);
  }

  @Get("days/:dayId/reviewable")
  @ApiOperation({ summary: "读取匿名评分用的作品，不暴露作者姓名" })
  getReviewable(@Param("dayId") dayId: string, @CurrentUser() user: ShowcaseUser) {
    return this.service.getReviewable(dayId, user);
  }

  @Post("days/:dayId/works")
  @ApiOperation({ summary: "学生提交或更新自己的作品网址" })
  submitWork(
    @Param("dayId") dayId: string,
    @Body() body: SubmitShowcaseWorkDto,
    @CurrentUser() user: ShowcaseUser
  ) {
    return this.service.submitWork(dayId, user, body.projectUrl);
  }

  @Put("works/:workId/rating")
  @ApiOperation({ summary: "匿名提交或更新一份作品审美评分与评语" })
  rateWork(
    @Param("workId") workId: string,
    @Body() body: RateShowcaseWorkDto,
    @CurrentUser() user: ShowcaseUser
  ) {
    return this.service.rateWork(workId, user, body);
  }
}
