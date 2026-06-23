import { Body, Controller, Get, Param, Post, UseGuards } from "@nestjs/common";
import { OrgsService } from "./orgs.service";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { OrgGuard } from "../common/guards/org.guard";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { ResponseMessage } from "../common/decorators/response-message.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import { AuthUser } from "../common/types/request";
import { CreateOrgDto, CreateOrgSchema } from "../shared/org.schema";

@Controller({ version: "1" })
@UseGuards(JwtAuthGuard)
export class OrgsController {
  constructor(private readonly orgs: OrgsService) {}

  @Post("orgs")
  @ResponseMessage("Workspace created")
  create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(CreateOrgSchema)) dto: CreateOrgDto,
  ) {
    return this.orgs.create(user.id, dto);
  }

  // Membership-gated read of a workspace by slug.
  @Get("org/:slug")
  @UseGuards(OrgGuard)
  @ResponseMessage("Workspace loaded")
  getBySlug(@Param("slug") slug: string) {
    return this.orgs.getBySlug(slug);
  }
}
