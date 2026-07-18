import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  UseGuards
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { IsBoolean, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from "class-validator";
import { UserRole } from "@prisma/client";
import { AuthGuard } from "../auth/auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import { WebsiteLotteryService } from "./website-lottery.service";

class LotteryOptionDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  label?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsBoolean()
  requiresCustomInput?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  sortOrder?: number;
}

type LotteryUser = { id: string; role: UserRole };

@ApiTags("website-lottery")
@ApiBearerAuth()
@Controller("website-lottery")
@UseGuards(AuthGuard)
export class WebsiteLotteryController {
  constructor(@Inject(WebsiteLotteryService) private readonly service: WebsiteLotteryService) {}

  @Get("days/:dayId")
  @ApiOperation({ summary: "读取某个 Day 的网站任务配置与当前学生结果" })
  getDay(@Param("dayId") dayId: string, @CurrentUser() user: LotteryUser) {
    return this.service.getDayLottery(dayId, user);
  }

  @Get("days/:dayId/results")
  @ApiOperation({ summary: "老师读取学生经 Agent 会话确认后的网站任务结果" })
  listResults(@Param("dayId") dayId: string, @CurrentUser() user: LotteryUser) {
    return this.service.listResults(dayId, user);
  }

  @Post("days/:dayId/options")
  @ApiOperation({ summary: "老师新增自定义网站任务" })
  createOption(@Param("dayId") dayId: string, @Body() body: LotteryOptionDto, @CurrentUser() user: LotteryUser) {
    return this.service.createOption(dayId, user, { ...body, label: body.label ?? "" });
  }

  @Patch("days/:dayId/options/:optionId")
  @ApiOperation({ summary: "老师编辑网站任务" })
  updateOption(@Param("dayId") dayId: string, @Param("optionId") optionId: string, @Body() body: LotteryOptionDto, @CurrentUser() user: LotteryUser) {
    return this.service.updateOption(dayId, optionId, user, body);
  }

  @Delete("days/:dayId/options/:optionId")
  @ApiOperation({ summary: "老师删除未被抽取的网站任务" })
  deleteOption(@Param("dayId") dayId: string, @Param("optionId") optionId: string, @CurrentUser() user: LotteryUser) {
    return this.service.deleteOption(dayId, optionId, user);
  }
}
