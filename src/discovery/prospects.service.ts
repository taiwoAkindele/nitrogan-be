import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, Prospect } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import {
  FeedbackDto,
  PaginatedProspects,
  ProspectDetailView,
  ProspectQueryDto,
  ProspectStatusDto,
  ProspectView,
} from "../shared/discovery.schema";

@Injectable()
export class ProspectsService {
  constructor(private readonly prisma: PrismaService) {}

  private toView(p: Prospect): ProspectView {
    return {
      id: p.id,
      companyName: p.companyName,
      industry: p.industry,
      location: p.location,
      employeeCount: p.employeeCount,
      employeeRange: p.employeeRange,
      websiteUrl: p.websiteUrl,
      description: p.description,
      intentScore: p.intentScore,
      intentLabel: p.intentLabel,
      status: p.status,
      segmentId: p.segmentId,
      createdAt: p.createdAt.toISOString(),
    };
  }

  async list(
    organizationId: string,
    q: ProspectQueryDto,
  ): Promise<PaginatedProspects> {
    const where: Prisma.ProspectWhereInput = { organizationId };
    if (q.status) where.status = q.status;
    if (q.search) {
      // Free-text over the fields a rep scans by.
      where.OR = [
        { companyName: { contains: q.search, mode: "insensitive" } },
        { industry: { contains: q.search, mode: "insensitive" } },
      ];
    }
    // Highest intent first by default; company A–Z is the stable alternative.
    const orderBy: Prisma.ProspectOrderByWithRelationInput =
      q.sort === "company"
        ? { companyName: "asc" }
        : { intentScore: "desc" };

    const { items, total } = await this.prisma.forOrg(organizationId, async (tx) => {
      // Sequential, not Promise.all: an interactive transaction runs over a
      // single connection and does not allow concurrent queries.
      const rows = await tx.prospect.findMany({
        where,
        orderBy,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      });
      const count = await tx.prospect.count({ where });
      return { items: rows, total: count };
    });

    return {
      items: items.map((p) => this.toView(p)),
      total,
      page: q.page,
      pageSize: q.pageSize,
      totalPages: Math.max(1, Math.ceil(total / q.pageSize)),
    };
  }

  async detail(
    organizationId: string,
    id: string,
    userId: string,
  ): Promise<ProspectDetailView> {
    const p = await this.prisma.forOrg(organizationId, (tx) =>
      tx.prospect.findFirst({
        where: { id, organizationId },
        include: { signals: true, personas: true, firmographics: true },
      }),
    );
    if (!p) throw new NotFoundException("Prospect not found");

    // Per-rep verdict (the lead_feedback table is keyed [prospectId, userId]).
    const fb = await this.prisma.leadFeedback.findUnique({
      where: { prospectId_userId: { prospectId: id, userId } },
    });

    return {
      ...this.toView(p),
      signals: p.signals.map((s) => ({
        id: s.id,
        type: s.type,
        title: s.title,
        description: s.description,
        scoreContribution: s.scoreContribution,
        outreachAngle: s.outreachAngle,
      })),
      personas: p.personas.map((x) => ({
        id: x.id,
        name: x.name,
        role: x.role,
        avatarUrl: x.avatarUrl,
      })),
      firmographics: p.firmographics.map((x) => ({
        id: x.id,
        label: x.label,
        value: x.value,
        highlight: x.highlight,
      })),
      feedback: fb?.verdict ?? null,
    };
  }

  async setStatus(
    organizationId: string,
    id: string,
    dto: ProspectStatusDto,
  ): Promise<ProspectView> {
    await this.ensureExists(organizationId, id);
    const p = await this.prisma.forOrg(organizationId, (tx) =>
      tx.prospect.update({ where: { id }, data: { status: dto.status } }),
    );
    return this.toView(p);
  }

  async feedback(
    organizationId: string,
    id: string,
    userId: string,
    dto: FeedbackDto,
  ): Promise<{ ok: true }> {
    await this.ensureExists(organizationId, id);
    // lead_feedback has no organization_id (child of prospect) so it is not
    // under RLS — the org check above is the isolation guard. Upsert so a rep can
    // change their verdict.
    await this.prisma.leadFeedback.upsert({
      where: { prospectId_userId: { prospectId: id, userId } },
      create: { prospectId: id, userId, verdict: dto.verdict },
      update: { verdict: dto.verdict },
    });
    return { ok: true };
  }

  private async ensureExists(organizationId: string, id: string): Promise<void> {
    const p = await this.prisma.forOrg(organizationId, (tx) =>
      tx.prospect.findFirst({ where: { id, organizationId }, select: { id: true } }),
    );
    if (!p) throw new NotFoundException("Prospect not found");
  }
}
