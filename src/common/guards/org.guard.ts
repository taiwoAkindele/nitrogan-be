import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { MembershipStatus } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { AuthenticatedRequest } from "../types/request";

/**
 * Confirms the authenticated user is an active member of the org named by the
 * `:slug` route param, then attaches OrgContext to the request. Run AFTER
 * JwtAuthGuard. Controllers under /org/:slug should apply both.
 */
@Injectable()
export class OrgGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = req.user;
    if (!user) throw new ForbiddenException("Not authenticated");

    const slugParam = req.params?.slug;
    const slug = Array.isArray(slugParam) ? slugParam[0] : slugParam;
    if (!slug) throw new NotFoundException("Workspace not specified");

    const org = await this.prisma.organization.findUnique({ where: { slug } });
    if (!org) throw new NotFoundException("Workspace not found");

    const membership = await this.prisma.membership.findUnique({
      where: {
        userId_organizationId: { userId: user.id, organizationId: org.id },
      },
    });

    if (!membership || membership.status !== MembershipStatus.active) {
      throw new ForbiddenException("Not a member of this workspace");
    }

    req.org = { organizationId: org.id, slug: org.slug, role: membership.role };
    return true;
  }
}
