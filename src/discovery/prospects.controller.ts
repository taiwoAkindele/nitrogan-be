import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { ProspectsService } from "./prospects.service";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { OrgGuard } from "../common/guards/org.guard";
import { CurrentOrg } from "../common/decorators/current-org.decorator";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { ResponseMessage } from "../common/decorators/response-message.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import { AuthUser, OrgContext } from "../common/types/request";
import {
  FeedbackDto,
  FeedbackSchema,
  ProspectQueryDto,
  ProspectQuerySchema,
  ProspectStatusDto,
  ProspectStatusSchema,
} from "../shared/discovery.schema";

@Controller({ path: "org/:slug/prospects", version: "1" })
@UseGuards(JwtAuthGuard, OrgGuard)
export class ProspectsController {
  constructor(private readonly prospects: ProspectsService) {}

  @Get()
  @ResponseMessage("Prospects loaded")
  list(
    @CurrentOrg() org: OrgContext,
    @Query(new ZodValidationPipe(ProspectQuerySchema)) q: ProspectQueryDto,
  ) {
    return this.prospects.list(org.organizationId, q);
  }

  @Get(":id")
  @ResponseMessage("Prospect loaded")
  detail(
    @CurrentOrg() org: OrgContext,
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
  ) {
    return this.prospects.detail(org.organizationId, id, user.id);
  }

  @Patch(":id/status")
  @ResponseMessage("Prospect updated")
  setStatus(
    @CurrentOrg() org: OrgContext,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(ProspectStatusSchema)) dto: ProspectStatusDto,
  ) {
    return this.prospects.setStatus(org.organizationId, id, dto);
  }

  @Post(":id/feedback")
  @ResponseMessage("Feedback recorded")
  feedback(
    @CurrentOrg() org: OrgContext,
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(FeedbackSchema)) dto: FeedbackDto,
  ) {
    return this.prospects.feedback(org.organizationId, id, user.id, dto);
  }
}
