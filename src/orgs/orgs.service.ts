import {
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Role } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { CreateOrgDto } from "../shared/org.schema";

@Injectable()
export class OrgsService {
  constructor(private readonly prisma: PrismaService) {}

  // Create a workspace and make the creator its Admin.
  async create(userId: string, dto: CreateOrgDto) {
    const exists = await this.prisma.organization.findUnique({
      where: { slug: dto.slug },
    });
    if (exists) throw new ConflictException("Workspace slug already taken");

    return this.prisma.$transaction(async (tx) => {
      const org = await tx.organization.create({
        data: { name: dto.name, slug: dto.slug },
      });
      await tx.membership.create({
        data: { userId, organizationId: org.id, role: Role.Admin },
      });
      return { id: org.id, slug: org.slug, name: org.name };
    });
  }

  // Resolve slug -> workspace summary (used by the FE to hydrate /org/[slug]).
  async getBySlug(slug: string) {
    const org = await this.prisma.organization.findUnique({ where: { slug } });
    if (!org) throw new NotFoundException("Workspace not found");
    return { id: org.id, slug: org.slug, name: org.name };
  }
}
