import { Module } from "@nestjs/common";
import { SegmentsController } from "./segments.controller";
import { SegmentsService } from "./segments.service";
import { DiscoveryController } from "./discovery.controller";
import { DiscoveryService } from "./discovery.service";
import { ProspectsController } from "./prospects.controller";
import { ProspectsService } from "./prospects.service";
import { OrgGuard } from "../common/guards/org.guard";

// The Discovery bounded context: build an ICP (segments) → match the company
// pool (discovery) → triage materialized prospects (prospects).
@Module({
  controllers: [SegmentsController, DiscoveryController, ProspectsController],
  providers: [SegmentsService, DiscoveryService, ProspectsService, OrgGuard],
})
export class DiscoveryModule {}
