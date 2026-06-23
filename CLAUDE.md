# Nitrogan Backend — Working Rules

NestJS 11 + Prisma/PostgreSQL API for a B2B sales-intelligence SaaS. Multi-tenant
(path-based `/org/:slug`), JWT auth, Zod validation, Postgres Row-Level Security.
**`ARCHITECTURE.md` is the source of truth for structure and design** — read it
before non-trivial work and keep it updated when the implementation changes.

These rules describe how we build here. Follow the established patterns in the
codebase over generic habits; when in doubt, match the nearest existing module.

---

## Commands

```bash
npm run start:dev      # watch-mode dev server
npm run build          # nest build
npm run typecheck      # tsc --noEmit  (run before considering work done)
npm run lint           # eslint --fix
npm run format         # prettier
npm test               # jest
npm run prisma:generate
npm run prisma:migrate # dev migration — ONLY with approval (see Database)
npm run db:seed
```

Run `npm run typecheck` and `npm run lint` after changes.

---

## Hard stops — never do these without explicit approval

- **Secrets / env files.** Never read, display, search, summarize, or modify:
  `.env`, `.env.*`, `*.pem`, `*.key`, `secrets/*`, `credentials/*`. Never expose
  API keys, tokens, passwords, certificates, or connection strings. If a config
  value is needed, ask the user to add it themselves.
- **Auth & security code.** Ask before touching authentication, authorization,
  guards, JWT/token handling, or password logic.
- **Database migrations & schema.** Never run migrations automatically. Never
  create/modify/delete a migration, change `schema.prisma`, drop tables, or touch
  production data without approval — **show the migration plan first**.
- **Dependencies.** Do not install new packages. Prefer existing project
  libraries and utilities; if a new dependency seems necessary, propose it and
  wait for approval.
- **Sensitive files.** Ask before modifying `package.json`, `package-lock.json`,
  `tsconfig*.json`, `nest-cli.json`, `Dockerfile`, `docker-compose.yml`,
  `.github/*`, `deployment/*`, `infrastructure/*`, `kubernetes/*`.
- **Git.** Never push to `main`. Never create commits unless explicitly asked
  (branching is fine — see Workflow). Do **not** add `Co-Authored-By` or any
  AI/assistant attribution trailer to commit messages.

---

## Database

- Prisma is the ORM; schema in `prisma/schema.prisma`, migrations in
  `prisma/migrations/`. DB access goes through `PrismaService` inside services —
  there is no separate repository layer; match that pattern.
- Tenant-scoped data is isolated by `organizationId` + Postgres RLS
  (`prisma/rls.sql`); scope queries via `PrismaService.forOrg()`. Never return
  cross-tenant data.
- Avoid N+1 queries (use Prisma `include`/`select`); paginate large lists;
  consider index implications when changing query shapes.

---

## Code organization & conventions

- Standard NestJS layout: a module per domain (`auth/`, `orgs/`, `members/`, …)
  with controller + service. Keep **controllers thin** — business logic lives in
  services. Use dependency injection, never manual instantiation.
- **Validation uses Zod, not class-validator.** Request schemas live in
  `src/shared/*.schema.ts` and are applied with `ZodValidationPipe`
  (`src/common/pipes/`). The global class-validator `ValidationPipe` is
  intentionally NOT registered — do not add it.
- Single Responsibility Principle; prefer small, focused services; extract
  reusable logic into shared modules; avoid circular dependencies.
- Comment non-obvious/complex logic with the *why*, not the *what*.

---

## API conventions

- **Versioning:** URI-versioned under the global prefix → routes resolve to
  `/api/v1/...` (`@Controller({ version: "1" })`). New endpoints follow this.
- **Responses are enveloped globally — return raw payloads from controllers.**
  - Success: `ResponseInterceptor` (`src/common/interceptors/`) wraps every 2xx
    response as `{ success: true, data, message, meta? }`. Controllers and
    services still `return` the bare payload — do **not** build the envelope by
    hand. `meta` is reserved for pagination.
  - Error: `AllExceptionsFilter` (`src/common/filters/`) produces
    `{ success: false, statusCode, message, errors?, path, timestamp }`.
- **Every endpoint must carry an action `message`.** The envelope's `message` is
  a short, human-readable description of what happened, written for the end user
  (e.g. "Login successful", "Member role updated", "Workspace created"). Set it
  per-handler with the `@ResponseMessage("…")` decorator
  (`src/common/decorators/`), which `ResponseInterceptor` injects into the
  envelope; default to a sensible generic if none is given. The frontend toasts
  this message on **actions** (mutations) — so phrase it as a completed action,
  not a noun. This applies to all endpoints, reads included (reads simply aren't
  toasted client-side).
  - Both shapes are each defined in **one** file (plus the matching unwrap in the
    frontend axios client, `Doro-FE/src/lib/api/client.ts`). Changing the
    envelope is a one-file-per-side refactor — never a sweep across endpoints.
  - To opt a route out (e.g. health probes that need an exact external shape),
    use `@SkipResponseEnvelope()` (`src/common/decorators/`).
- Preserve backward compatibility. Don't remove existing response fields without
  approval; support old + new shapes during a migration; document breaking
  changes before implementing.

---

## TypeScript

- Strict typing. Avoid `any` and unnecessary type assertions. Prefer interfaces
  and explicit types. Reuse the shared types in `src/shared/` and
  `src/common/types/`.

---

## Workflow — feature-based, never lumped together

Keep every change scoped to a single concern. **Do not bundle unrelated
features, fixes, or refactors into one change set, branch, or commit.**

**Before implementing:**
1. Explain the proposed approach.
2. Identify affected modules.
3. Highlight potential breaking changes.
4. Work on a dedicated feature branch — one branch per feature/fix, never mixed.

**After implementing:**
1. Summarize the changes.
2. List modified files.
3. Mention any follow-up work.

---

## Developer experience & onboarding

Optimize for a developer becoming productive quickly:
- A fresh clone should run from documented steps in `README.md` — keep setup,
  env, run/migrate/seed commands accurate there.
- Build with refactoring in mind: centralize cross-cutting behavior (envelopes,
  validation, auth, error handling) in one place so a change is one edit, not a
  120-file sweep. The response envelope above is the reference example.
- Keep modules predictable and consistent so patterns transfer between domains;
  a new endpoint should look like the existing ones.
- Favor clear names and small files over cleverness. Update `ARCHITECTURE.md`
  and `README.md` when structure or workflows change.

---

## Performance

- Avoid N+1 queries. Paginate large datasets (use the envelope `meta`).
  Consider indexing when changing query shapes. Prefer query builders for
  complex queries.

---

## Logging

- Use the NestJS `Logger` (pino). Include meaningful context. Never log secrets,
  tokens, or request bodies that may contain credentials.
