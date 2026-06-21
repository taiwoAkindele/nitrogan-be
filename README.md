# Nitrogan — Backend (`Doro-BE`)

NestJS API for the Nitrogan sales-intelligence platform. See
[`ARCHITECTURE.md`](./ARCHITECTURE.md) for the design and decisions.

This is the **Phase 0** scaffold: foundation, auth (JWT), orgs + memberships,
Postgres + Prisma + RLS, Docker, and CI. Phases 1–5 (discovery, prospects,
campaigns, sending, scoring) build on this — see the phased plan in the
architecture doc.

## Stack

NestJS 11 · TypeScript · Prisma · PostgreSQL (RLS) · Zod · JWT (argon2) · pino ·
Redis/BullMQ (Phase 3+).

## Prerequisites

- Node 24+, npm
- Docker (for local Postgres + Redis)

## Quick start

```bash
cp .env.example .env            # adjust secrets
docker compose up -d            # Postgres + Redis
npm install
npm run prisma:generate
npm run prisma:migrate          # creates tables (first run names the migration)
psql "$DATABASE_URL" -f prisma/rls.sql   # apply Row-Level Security policies
npm run db:seed                 # admin@nitrogan.dev / password123, org "default"
npm run start:dev               # http://localhost:8000/api
```

> **RLS note:** the role in `DATABASE_URL` must NOT be a superuser, or the
> policies in `prisma/rls.sql` are bypassed. For local dev the default
> `nitrogan` role works; in production use a dedicated non-superuser app role.

## Verify

```bash
curl http://localhost:8000/api/health
curl -X POST http://localhost:8000/api/v1/auth/login \
  -H 'content-type: application/json' \
  -d '{"email":"admin@nitrogan.dev","password":"password123"}'
```

## API surface (Phase 0)

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/api/health`, `/api/health/ready` | — | liveness / readiness |
| POST | `/api/v1/auth/register` | — | optional `organizationName` creates a workspace |
| POST | `/api/v1/auth/login` | — | returns session + tokens |
| POST | `/api/v1/auth/refresh` | refresh token | cookie or bearer |
| POST | `/api/v1/auth/invite/accept` | invite token | |
| GET | `/api/v1/auth/me` | access token | |
| POST | `/api/v1/orgs` | access token | create workspace (creator = Admin) |
| GET | `/api/v1/org/:slug` | member | resolve workspace |
| GET | `/api/v1/org/:slug/members` | member | team list |
| GET | `/api/v1/org/:slug/members/seats` | member | seat usage |
| POST | `/api/v1/org/:slug/members/invite` | Admin | invite (returns token until ESP lands) |
| PATCH | `/api/v1/org/:slug/members/:id/role` | Admin | change role |
| DELETE | `/api/v1/org/:slug/members/:id` | Admin | deactivate (re-invite model) |

## Project layout

```
prisma/        schema.prisma (full model), rls.sql, seed.ts
src/
  config/      env validation (zod, fail-fast)
  prisma/      PrismaService.forOrg() — RLS session wiring
  common/      guards (Jwt/Org/Roles), decorators, zod pipe, error filter
  shared/      Zod schemas = API contract (monorepo-extraction ready)
  auth/        register/login/refresh/invite, JWT strategy
  orgs/        workspace CRUD + slug resolution
  members/     team, seats, invites, roles (Admin-gated)
  health/      liveness/readiness
```

## Connecting the frontend

Set `Doro-FE`'s `NEXT_PUBLIC_API_URL=http://localhost:8000/api`. Replace the FE's
placeholder auth with real calls to `/v1/auth/*`; store the access token and send
it as `Authorization: Bearer`. Wire each feature's TanStack Query hooks to the
matching endpoints as Phases 1–3 land them.
