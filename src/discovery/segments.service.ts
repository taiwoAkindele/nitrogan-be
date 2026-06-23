import { Injectable, NotFoundException } from "@nestjs/common";
import { IcpSegment, Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import {
  SegmentInputDto,
  SegmentUpdateDto,
  SegmentView,
} from "../shared/discovery.schema";

@Injectable()
export class SegmentsService {
  constructor(private readonly prisma: PrismaService) {}

  private toView(s: IcpSegment): SegmentView {
    return {
      id: s.id,
      name: s.name,
      industries: s.industries,
      geographies: s.geographies,
      companySizeMin: s.companySizeMin,
      companySizeMax: s.companySizeMax,
      techIds: s.techIds,
      intentTriggers: (s.intentTriggers ?? {}) as Record<string, boolean>,
      createdAt: s.createdAt.toISOString(),
      updatedAt: s.updatedAt.toISOString(),
    };
  }

  list(organizationId: string): Promise<SegmentView[]> {
    return this.prisma
      .forOrg(organizationId, (tx) =>
        tx.icpSegment.findMany({
          where: { organizationId },
          orderBy: { updatedAt: "desc" },
        }),
      )
      .then((rows) => rows.map((r) => this.toView(r)));
  }

  /** Returns the org's most recently updated segment, if any (for resume-on-open). */
  latest(organizationId: string): Promise<SegmentView | null> {
    return this.prisma
      .forOrg(organizationId, (tx) =>
        tx.icpSegment.findFirst({
          where: { organizationId },
          orderBy: { updatedAt: "desc" },
        }),
      )
      .then((s) => (s ? this.toView(s) : null));
  }

  async get(organizationId: string, id: string): Promise<SegmentView> {
    const s = await this.prisma.forOrg(organizationId, (tx) =>
      tx.icpSegment.findFirst({ where: { id, organizationId } }),
    );
    if (!s) throw new NotFoundException("Segment not found");
    return this.toView(s);
  }

  async create(
    organizationId: string,
    dto: SegmentInputDto,
  ): Promise<SegmentView> {
    const s = await this.prisma.forOrg(organizationId, (tx) =>
      tx.icpSegment.create({
        data: {
          organizationId,
          name: dto.name,
          industries: dto.industries,
          geographies: dto.geographies,
          companySizeMin: dto.companySizeMin,
          companySizeMax: dto.companySizeMax,
          techIds: dto.techIds,
          intentTriggers: dto.intentTriggers as Prisma.InputJsonValue,
        },
      }),
    );
    return this.toView(s);
  }

  async update(
    organizationId: string,
    id: string,
    dto: SegmentUpdateDto,
  ): Promise<SegmentView> {
    await this.get(organizationId, id); // 404 if not in this org
    const s = await this.prisma.forOrg(organizationId, (tx) =>
      tx.icpSegment.update({
        where: { id },
        data: {
          name: dto.name,
          industries: dto.industries,
          geographies: dto.geographies,
          companySizeMin: dto.companySizeMin,
          companySizeMax: dto.companySizeMax,
          techIds: dto.techIds,
          intentTriggers: dto.intentTriggers as Prisma.InputJsonValue | undefined,
        },
      }),
    );
    return this.toView(s);
  }

  async remove(organizationId: string, id: string): Promise<{ ok: true }> {
    await this.get(organizationId, id);
    await this.prisma.forOrg(organizationId, (tx) =>
      tx.icpSegment.delete({ where: { id } }),
    );
    return { ok: true };
  }
}
