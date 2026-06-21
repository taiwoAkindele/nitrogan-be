import { Module } from "@nestjs/common";
import { OrgsController } from "./orgs.controller";
import { OrgsService } from "./orgs.service";
import { MembersController } from "../members/members.controller";
import { MembersService } from "../members/members.service";
import { OrgGuard } from "../common/guards/org.guard";

// Orgs + members are one bounded context (workspace administration).
@Module({
  controllers: [OrgsController, MembersController],
  providers: [OrgsService, MembersService, OrgGuard],
})
export class OrgsModule {}
