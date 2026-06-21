import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { randomBytes } from "crypto";
import { MembershipStatus } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import {
  InviteMemberDto,
  SeatUsageView,
  TeamMemberView,
  UpdateMemberRoleDto,
} from "../shared/org.schema";

const DEFAULT_SEATS = 5;
const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

@Injectable()
export class MembersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(organizationId: string): Promise<TeamMemberView[]> {
    const memberships = await this.prisma.membership.findMany({
      where: { organizationId },
      include: { user: true },
      orderBy: { createdAt: "asc" },
    });
    return memberships.map((m) => ({
      id: m.id,
      userId: m.userId,
      name: m.user.name,
      email: m.user.email,
      role: m.role,
      avatarInitial: m.user.name.charAt(0).toUpperCase(),
      status: m.status,
    }));
  }

  async seats(organizationId: string): Promise<SeatUsageView> {
    const used = await this.prisma.membership.count({
      where: { organizationId, status: MembershipStatus.active },
    });
    return { used, total: DEFAULT_SEATS };
  }

  // Admin-only (enforced by RolesGuard at the controller).
  async invite(organizationId: string, dto: InviteMemberDto) {
    const already = await this.prisma.membership.findFirst({
      where: { organizationId, user: { email: dto.email } },
    });
    if (already) throw new BadRequestException("User is already a member");

    const { used, total } = await this.seats(organizationId);
    if (used >= total) throw new BadRequestException("No seats available");

    const token = randomBytes(32).toString("hex");
    const invite = await this.prisma.invitation.create({
      data: {
        organizationId,
        email: dto.email,
        role: dto.role,
        token,
        expiresAt: new Date(Date.now() + INVITE_TTL_MS),
      },
    });
    // Phase 3: send the invite email via the ESP. For now, return the token so
    // the flow is testable end-to-end.
    return { id: invite.id, email: invite.email, token: invite.token };
  }

  async updateRole(
    organizationId: string,
    membershipId: string,
    dto: UpdateMemberRoleDto,
  ) {
    const membership = await this.prisma.membership.findFirst({
      where: { id: membershipId, organizationId },
    });
    if (!membership) throw new NotFoundException("Member not found");

    return this.prisma.membership.update({
      where: { id: membershipId },
      data: { role: dto.role },
    });
  }

  // Deactivate rather than delete (a job change is a re-invite, per the
  // tenancy decision in the product brief).
  async deactivate(organizationId: string, membershipId: string) {
    const membership = await this.prisma.membership.findFirst({
      where: { id: membershipId, organizationId },
    });
    if (!membership) throw new NotFoundException("Member not found");

    return this.prisma.membership.update({
      where: { id: membershipId },
      data: { status: MembershipStatus.deactivated },
    });
  }
}
