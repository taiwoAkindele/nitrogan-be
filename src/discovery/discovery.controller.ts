import { Body, Controller, Get, Post, UseGuards } from "@nestjs/common";
import { DiscoveryService } from "./discovery.service";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { OrgGuard } from "../common/guards/org.guard";
import { CurrentOrg } from "../common/decorators/current-org.decorator";
import { ResponseMessage } from "../common/decorators/response-message.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import { OrgContext } from "../common/types/request";
import {
  PreviewInputDto,
  PreviewInputSchema,
  RunInputDto,
  RunInputSchema,
} from "../shared/discovery.schema";

@Controller({ path: "org/:slug/discovery", version: "1" })
@UseGuards(JwtAuthGuard, OrgGuard)
export class DiscoveryController {
  constructor(private readonly discovery: DiscoveryService) {}

  @Get("options")
  @ResponseMessage("Discovery options loaded")
  options() {
    return this.discovery.options();
  }

  @Post("preview")
  @ResponseMessage("Audience preview ready")
  preview(
    @CurrentOrg() org: OrgContext,
    @Body(new ZodValidationPipe(PreviewInputSchema)) dto: PreviewInputDto,
  ) {
    return this.discovery.preview(org.organizationId, dto);
  }

  @Post("run")
  @ResponseMessage("Discovery complete")
  run(
    @CurrentOrg() org: OrgContext,
    @Body(new ZodValidationPipe(RunInputSchema)) dto: RunInputDto,
  ) {
    return this.discovery.run(org.organizationId, dto.segmentId);
  }
}
