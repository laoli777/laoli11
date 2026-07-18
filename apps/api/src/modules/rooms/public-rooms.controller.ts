import { Controller, Get, Inject, Param, Post, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { AuthGuard } from "../auth/auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import type { CurrentUser as CurrentUserType } from "./rooms.types";
import { PublicRoomsService } from "./public-rooms.service";

@ApiTags("rooms")
@ApiBearerAuth()
@Controller("rooms/public")
@UseGuards(AuthGuard)
export class PublicRoomsController {
  constructor(@Inject(PublicRoomsService) private readonly publicRoomsService: PublicRoomsService) {}

  @ApiOperation({ summary: "搜索公共协作区" })
  @Get()
  list(
    @Query("zone") zone: string,
    @Query("query") query: string | undefined,
    @CurrentUser() user: CurrentUserType
  ) {
    return this.publicRoomsService.list(zone, query, user);
  }

  @ApiOperation({ summary: "获取公共协作区详情" })
  @Get(":roomId")
  getDetail(@Param("roomId") roomId: string, @CurrentUser() user: CurrentUserType) {
    return this.publicRoomsService.getDetail(roomId, user);
  }

  @ApiOperation({ summary: "加入公共协作区" })
  @Post(":roomId/join")
  join(@Param("roomId") roomId: string, @CurrentUser() user: CurrentUserType) {
    return this.publicRoomsService.join(roomId, user);
  }

  @ApiOperation({ summary: "离开公共协作区" })
  @Post(":roomId/leave")
  leave(@Param("roomId") roomId: string, @CurrentUser() user: CurrentUserType) {
    return this.publicRoomsService.leave(roomId, user);
  }
}
