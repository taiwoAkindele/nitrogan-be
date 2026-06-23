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
import { SegmentsService } from "./segments.service";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { OrgGuard } from "../common/guards/org.guard";
import { CurrentOrg } from "../common/decorators/current-org.decorator";
import { ResponseMessage } from "../common/decorators/response-message.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import { OrgContext } from "../common/types/request";
import {
  SegmentInputDto,
  SegmentInputSchema,
  SegmentUpdateDto,
  SegmentUpdateSchema,
} from "../shared/discovery.schema";

@Controller({ path: "org/:slug/segments", version: "1" })
@UseGuards(JwtAuthGuard, OrgGuard)
export class SegmentsController {
  constructor(private readonly segments: SegmentsService) {}

  @Get()
  @ResponseMessage("Segments loaded")
  list(@CurrentOrg() org: OrgContext) {
    return this.segments.list(org.organizationId);
  }

  @Get("latest")
  @ResponseMessage("Latest segment loaded")
  latest(@CurrentOrg() org: OrgContext) {
    return this.segments.latest(org.organizationId);
  }

  @Get(":id")
  @ResponseMessage("Segment loaded")
  get(@CurrentOrg() org: OrgContext, @Param("id") id: string) {
    return this.segments.get(org.organizationId, id);
  }

  @Post()
  @ResponseMessage("Segment saved")
  create(
    @CurrentOrg() org: OrgContext,
    @Body(new ZodValidationPipe(SegmentInputSchema)) dto: SegmentInputDto,
  ) {
    return this.segments.create(org.organizationId, dto);
  }

  @Patch(":id")
  @ResponseMessage("Segment updated")
  update(
    @CurrentOrg() org: OrgContext,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(SegmentUpdateSchema)) dto: SegmentUpdateDto,
  ) {
    return this.segments.update(org.organizationId, id, dto);
  }

  @Delete(":id")
  @ResponseMessage("Segment deleted")
  remove(@CurrentOrg() org: OrgContext, @Param("id") id: string) {
    return this.segments.remove(org.organizationId, id);
  }
}
