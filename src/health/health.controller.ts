import { Controller, Get } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { SkipResponseEnvelope } from "../common/decorators/skip-response-envelope.decorator";

// Health probes keep their exact shape (orchestrators expect it) — no envelope.
@SkipResponseEnvelope()
@Controller("health")
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  // Liveness: process is up.
  @Get()
  live(): { status: string } {
    return { status: "ok" };
  }

  // Readiness: dependencies (DB) reachable.
  @Get("ready")
  async ready(): Promise<{ status: string; db: string }> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { status: "ok", db: "up" };
    } catch {
      return { status: "degraded", db: "down" };
    }
  }
}
