import { PrismaClient, Role } from "@prisma/client";
import * as argon2 from "argon2";

const prisma = new PrismaClient();

// Seeds the placeholder workspace the FE redirects to (`/org/default`) plus an
// admin user, so the app is usable immediately after `npm run db:seed`.
async function main() {
  const org = await prisma.organization.upsert({
    where: { slug: "default" },
    update: {},
    create: { slug: "default", name: "Nitrogan Demo Workspace" },
  });

  const passwordHash = await argon2.hash("password123");
  const admin = await prisma.user.upsert({
    where: { email: "admin@nitrogan.dev" },
    update: {},
    create: {
      email: "admin@nitrogan.dev",
      name: "Demo Admin",
      passwordHash,
    },
  });

  await prisma.membership.upsert({
    where: {
      userId_organizationId: { userId: admin.id, organizationId: org.id },
    },
    update: { role: Role.Admin },
    create: { userId: admin.id, organizationId: org.id, role: Role.Admin },
  });

  // eslint-disable-next-line no-console
  console.log(
    `Seeded org "${org.slug}" with admin admin@nitrogan.dev / password123`,
  );
}

main()
  .catch((e) => {
    // eslint-disable-next-line no-console
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
