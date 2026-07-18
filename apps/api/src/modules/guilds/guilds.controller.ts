import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  UseGuards
} from "@nestjs/common";
import { IsIn, IsString } from "class-validator";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { UserRole } from "@prisma/client";
import { AuthGuard } from "../auth/auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import { GuildsService, type GuildActor } from "./guilds.service";

class CreateGuildDto {
  @IsString()
  name!: string;

  @IsString()
  description!: string;
}

class CreateGuildInvitationDto {
  @IsString()
  email!: string;
}

class UpdateGuildMemberRoleDto {
  @IsIn(["vice_leader", "member"])
  role!: "vice_leader" | "member";
}

class CreateGuildMeetingDto {
  @IsString()
  title!: string;

  @IsString()
  agenda!: string;
}

@ApiTags("guilds")
@ApiBearerAuth()
@Controller("guilds")
@UseGuards(AuthGuard)
export class GuildsController {
  constructor(
    @Inject(GuildsService) private readonly guildsService: GuildsService
  ) {}

  @ApiOperation({ summary: "获取公会列表", description: "返回所有公会列表，包含成员数、协作积分和描述信息" })
  @Get()
  list(@CurrentUser() user: GuildActor) {
    return this.guildsService.list(user);
  }

  @ApiOperation({ summary: "创建公会", description: "创建新公会并自动将创建者设为公会会长" })
  @Post()
  create(
    @Body() body: CreateGuildDto,
    @CurrentUser() user: { id: string; role: UserRole; displayName: string }
  ) {
    return this.guildsService.create(body, user);
  }

  @ApiOperation({ summary: "申请加入排行榜中的工会" })
  @Post(":guildId/join-requests")
  requestJoin(
    @Param("guildId") guildId: string,
    @CurrentUser() user: GuildActor
  ) {
    return this.guildsService.requestJoin(guildId, user);
  }

  @ApiOperation({ summary: "获取当前工会的待审批加入申请" })
  @Get(":guildId/join-requests")
  listJoinRequests(
    @Param("guildId") guildId: string,
    @CurrentUser() user: GuildActor
  ) {
    return this.guildsService.listJoinRequests(guildId, user);
  }

  @ApiOperation({ summary: "会长接受加入申请" })
  @Post(":guildId/join-requests/:requestId/approve")
  approveJoinRequest(
    @Param("guildId") guildId: string,
    @Param("requestId") requestId: string,
    @CurrentUser() user: GuildActor
  ) {
    return this.guildsService.respondToJoinRequest(guildId, requestId, true, user);
  }

  @ApiOperation({ summary: "会长拒绝加入申请" })
  @Post(":guildId/join-requests/:requestId/reject")
  rejectJoinRequest(
    @Param("guildId") guildId: string,
    @Param("requestId") requestId: string,
    @CurrentUser() user: GuildActor
  ) {
    return this.guildsService.respondToJoinRequest(guildId, requestId, false, user);
  }

  @ApiOperation({ summary: "获取当前成员的私有工会协作室" })
  @Get("me/workspace")
  getWorkspace(@CurrentUser() user: GuildActor) {
    return this.guildsService.getWorkspace(user);
  }

  @ApiOperation({ summary: "邀请学生加入工会" })
  @Post(":guildId/invitations")
  invite(
    @Param("guildId") guildId: string,
    @Body() body: CreateGuildInvitationDto,
    @CurrentUser() user: GuildActor
  ) {
    return this.guildsService.invite(guildId, body, user);
  }

  @ApiOperation({ summary: "获取我的工会邀请" })
  @Get("invitations/me")
  listMyInvitations(@CurrentUser() user: GuildActor) {
    return this.guildsService.listMyInvitations(user);
  }

  @ApiOperation({ summary: "接受工会邀请" })
  @Post("invitations/:invitationId/accept")
  acceptInvitation(
    @Param("invitationId") invitationId: string,
    @CurrentUser() user: GuildActor
  ) {
    return this.guildsService.acceptInvitation(invitationId, user);
  }

  @ApiOperation({ summary: "拒绝工会邀请" })
  @Post("invitations/:invitationId/decline")
  declineInvitation(
    @Param("invitationId") invitationId: string,
    @CurrentUser() user: GuildActor
  ) {
    return this.guildsService.declineInvitation(invitationId, user);
  }

  @ApiOperation({ summary: "获取工会成员列表" })
  @Get(":guildId/members")
  listMembers(@Param("guildId") guildId: string) {
    return this.guildsService.listMembers(guildId);
  }

  @ApiOperation({ summary: "会长任命或取消副会长" })
  @Post(":guildId/members/:userId/role")
  updateMemberRole(
    @Param("guildId") guildId: string,
    @Param("userId") userId: string,
    @Body() body: UpdateGuildMemberRoleDto,
    @CurrentUser() user: GuildActor
  ) {
    return this.guildsService.updateMemberRole(guildId, userId, body, user);
  }

  @ApiOperation({ summary: "会长或副会长发起工会会议" })
  @Post(":guildId/meetings")
  startMeeting(
    @Param("guildId") guildId: string,
    @Body() body: CreateGuildMeetingDto,
    @CurrentUser() user: GuildActor
  ) {
    return this.guildsService.startMeeting(guildId, body, user);
  }

  @ApiOperation({ summary: "会长或副会长结束工会会议" })
  @Post(":guildId/meetings/:meetingId/end")
  endMeeting(
    @Param("guildId") guildId: string,
    @Param("meetingId") meetingId: string,
    @CurrentUser() user: GuildActor
  ) {
    return this.guildsService.endMeeting(guildId, meetingId, user);
  }

  @ApiOperation({ summary: "移除工会成员" })
  @Post(":guildId/members/:userId/remove")
  removeMember(
    @Param("guildId") guildId: string,
    @Param("userId") userId: string,
    @CurrentUser() user: GuildActor
  ) {
    return this.guildsService.removeMember(guildId, userId, user);
  }
}
