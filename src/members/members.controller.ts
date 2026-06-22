import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from "@nestjs/common";
import { Role } from "@prisma/client";
import { MembersService } from "./members.service";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { OrgGuard } from "../common/guards/org.guard";
import { RolesGuard } from "../common/guards/roles.guard";
import { Roles } from "../common/decorators/roles.decorator";
import { CurrentOrg } from "../common/decorators/current-org.decorator";
import { ResponseMessage } from "../common/decorators/response-message.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import { OrgContext } from "../common/types/request";
import {
  InviteMemberDto,
  InviteMemberSchema,
  UpdateMemberRoleDto,
  UpdateMemberRoleSchema,
} from "../shared/org.schema";

// All routes are workspace-scoped and require active membership.
@Controller({ path: "org/:slug/members", version: "1" })
@UseGuards(JwtAuthGuard, OrgGuard, RolesGuard)
export class MembersController {
  constructor(private readonly members: MembersService) {}

  @Get()
  @ResponseMessage("Members loaded")
  list(@CurrentOrg() org: OrgContext) {
    return this.members.list(org.organizationId);
  }

  @Get("seats")
  @ResponseMessage("Seat usage loaded")
  seats(@CurrentOrg() org: OrgContext) {
    return this.members.seats(org.organizationId);
  }

  @Post("invite")
  @Roles(Role.Admin)
  @ResponseMessage("Invitation sent")
  invite(
    @CurrentOrg() org: OrgContext,
    @Body(new ZodValidationPipe(InviteMemberSchema)) dto: InviteMemberDto,
  ) {
    return this.members.invite(org.organizationId, dto);
  }

  @Patch(":membershipId/role")
  @Roles(Role.Admin)
  @ResponseMessage("Member role updated")
  updateRole(
    @CurrentOrg() org: OrgContext,
    @Param("membershipId") membershipId: string,
    @Body(new ZodValidationPipe(UpdateMemberRoleSchema))
    dto: UpdateMemberRoleDto,
  ) {
    return this.members.updateRole(org.organizationId, membershipId, dto);
  }

  @Delete(":membershipId")
  @Roles(Role.Admin)
  @ResponseMessage("Member deactivated")
  deactivate(
    @CurrentOrg() org: OrgContext,
    @Param("membershipId") membershipId: string,
  ) {
    return this.members.deactivate(org.organizationId, membershipId);
  }
}
