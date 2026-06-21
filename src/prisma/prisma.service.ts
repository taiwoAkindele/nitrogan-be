import {
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { Prisma, PrismaClient } from "@prisma/client";

/**
 * Prisma client with tenant scoping helpers.
 *
 * `forOrg(orgId, fn)` opens a transaction, sets the `app.current_org` GUC that
 * the RLS policies (prisma/rls.sql) read, then runs the callback. Every
 * tenant-scoped query inside is automatically isolated to that org at the DB
 * layer — the backstop behind application-level `where: { organizationId }`.
 */
@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  async forOrg<T>(
    organizationId: string,
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.$transaction(async (tx) => {
      // SET LOCAL is scoped to this transaction only.
      await tx.$executeRaw`SELECT set_config('app.current_org', ${organizationId}, true)`;
      return fn(tx);
    });
  }
}
