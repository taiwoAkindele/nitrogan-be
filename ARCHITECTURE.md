# Nitrogan — Backend Architecture

> This document describes the **target backend architecture** and the decisions
> behind it. It is a living document — update it as the implementation evolves.
> The frontend counterpart lives in `Doro-FE/ARCHITECTURE.md`.

## Context

**Nitrogan** is a B2B sales-intelligence platform. The product loop is
**Discover → Review → Act**:

- **Discover** (`/strategy`) — define an ICP, see a live reach prediction.
- **Review** (`/leads`) — triage matched prospects with intent scores + signals.
- **Act** (`/`, campaigns) — launch assisted (human-in-the-loop) outreach.

The frontend (`Doro-FE`) is a complete Next.js app running on mock fixtures and
already defines the full domain contract (`Prospect`, `Campaign`, `SequenceStep`,
`BuilderState`, etc.). This backend implements that contract.

`Doro-BE` was previously empty; this is a greenfield service.

---

## Decisions (the three forks)

### A. Stack — **NestJS (TypeScript)** for the app backend; Python reserved for scoring/data later

- Same language as the FE → a **shared types package** (Zod) makes the API contract
  and FE types a single source of truth (no drift).
- v1 work is auth, RBAC, CRUD, a campaign→approval→send state machine, and
  background jobs — NestJS's wheelhouse (DI, modules, guards, BullMQ).
- ML/data work is a **bounded subsystem**. When it's real, it becomes a separate
  **FastAPI (Python)** service called over an internal API / job queue — we do not
  drag the whole transactional backend into Python before that pays off.

### B. v1 scope — the full FE; lead-gen → campaign-launch is core; **assisted sending in scope**; CRM/integrations deferred

The FE already has the human-in-the-loop approval queue, so sending is
**approve-then-send** via an ESP — no autonomous bots, no mailbox-pool/domain
warm-up in v1.

### C. Signal source — **Hybrid (buy now, build the moat)**

Pure in-house data on day one is a 6–12 month detour, and an in-house model is
worthless until labeled data exists — and the labels come from the `LeadFeedback`
loop, which only produces signal once real users work real prospects. Therefore:

1. **v1:** ingest from a 3rd-party provider behind a `SignalProvider` adapter.
2. **v1 (cheap, do now):** capture every `lead_feedback` rating + campaign outcome.
3. **v2:** Python scoring service re-ranks provider data using accumulated feedback.
4. **v3+:** proprietary crawled signals where providers are weak.

The provider is hidden behind an interface from day one, so "buy now, build later"
needs no rewrite.

---

## System context

```
                       ┌─────────────────────────────────────┐
   Doro-FE (Next.js) ──┤  NestJS API  (Doro-BE)  :8000/api    │
   TanStack Query      │  auth, orgs, members, discovery,     │
                       │  prospects, signals, scoring(seam),  │
                       │  campaigns, sequences, approvals,    │
                       │  sending, settings                   │
                       └───┬───────────┬──────────┬────────────┘
                           │           │          │
                    ┌──────▼───┐  ┌────▼────┐  ┌──▼────────────┐
                    │ Postgres │  │ Redis + │  │ External:     │
                    │ (+ RLS)  │  │ BullMQ  │  │ ESP, data     │
                    └──────────┘  │ workers │  │ provider      │
                                  └────┬────┘  └───────────────┘
                            ┌──────────▼─────────────┐
                            │ Python scoring service │  ← v2, not v1
                            └────────────────────────┘
```

**Shared types:** for now they live in `src/shared` (Zod schemas + inferred types).
Extraction path: lift `src/shared` into a `packages/shared` workspace when `Doro-FE`
and `Doro-BE` are unified into a monorepo; the FE then imports the same package.

---

## Multi-tenancy

- Every business row carries `organization_id`.
- **Postgres Row-Level Security (RLS)** is the backstop: a missing `WHERE org_id=`
  in code cannot leak data across tenants. The request's org id is pushed into a
  session variable (`app.current_org`) that RLS policies read.
- `user ↔ organization` is a **many-to-many `memberships`** join table (the agency
  hedge) — never a FK on `user`. No org switcher is built; one org per user in the UX.
- URLs use the org **slug** (`/org/[slug]`); the API resolves slug → org.

---

## Data model (from the FE types)

| Table | Source FE type | Notes |
|---|---|---|
| `organizations` | — | `slug` unique; drives routing |
| `users` | — | no `organization_id` |
| `memberships` | — | `role: Admin\|Member`, agency hedge |
| `invitations` | `/invite` page | tokened, expiring |
| `icp_segments` | `BuilderState` | persists ICP; the §2.3 gap |
| `prospects` | `ProspectDetail` | org-scoped, `status`, `intent_score` |
| `signals` | `Signal` | `score_contribution`, `outreach_angle` |
| `personas`, `firmographics` | `Persona`, `Firmographic` | prospect children |
| `lead_feedback` | `LeadFeedback` | **the moat table** — capture from day one |
| `campaigns` | `Campaign` | `status`, `approval_mode`, `segment_id` |
| `sequence_steps` | `SequenceStep` | the editor FE currently has read-only |
| `campaign_prospects` | — | persisted enrolled audience (the §2.3 gap) |
| `messages` | `PendingMessage` | approval queue + sent log = one table by status |
| `sending_profiles` | `SendingProfile` | mailbox, domain status, daily cap |
| `suppression_list` | — | opt-outs/bounces (compliance) |
| `integrations` | `Integration` | schema present, OAuth deferred |

See `prisma/schema.prisma` for the authoritative schema.

---

## Module breakdown (bounded contexts)

```
src/
  common/      guards, interceptors, decorators, zod pipe, errors
  prisma/      PrismaService (+ RLS session wiring)
  config/      env validation + typed config
  health/      liveness/readiness
  auth/        register, login (JWT access+refresh), reset, invite accept
  orgs/        org CRUD, slug resolution
  members/     membership + RBAC, invitations, seats
  discovery/   ICP segments CRUD + prediction endpoint
  prospects/   inbox (search/sort/filter/bulk), detail, status, feedback
  signals/     SignalProvider adapter layer (ingest/enrich/normalize)
  scoring/     IntentScorer seam; v1 rules, v2 → Python service
  campaigns/   CRUD, draft→launch state machine, seed-from-ICP
  sequences/   step CRUD
  approvals/   pending-message queue: approve/skip/all/undo
  sending/     MailSender adapter, dispatch worker, caps, suppression, webhooks
  settings/    team, seats, sending profiles, integrations
  jobs/        BullMQ queues + workers
```

Each module exposes a thin REST controller matching the shape the FE's TanStack
Query hooks expect.

---

## Two subsystems that need real design

### 1. Campaign → approval → sending state machine

```
Campaign: draft ──launch──► active ⇄ paused
Message:  pending ──approve──► approved ──worker──► sent ──webhook──► replied
            └──skip──► skipped                └──► bounced ──► suppress
```

- **Generation:** launch (or a cron tick) enqueues per-prospect-per-due-step message
  generation → rows land `pending`. `auto` mode lands them `approved`.
- **Approval queue** = `messages WHERE status='pending'`. Approve/skip/approve-all/undo
  are status transitions.
- **Dispatch worker** pulls `approved`, enforces **send caps + suppression +
  business hours**, sends via ESP, marks `sent`. Rate-limited per sending profile.
- **Inbound webhooks** mark `replied`/`bounced`; bounces auto-suppress; reply/meeting
  events feed campaign metrics *and* the scoring outcome data.
- **Idempotency is non-negotiable:** unique `(campaign_id, prospect_id, step_order)`
  + an idempotency key on dispatch so a retried job never double-sends.

### 2. Signals ingestion + scoring seam

- `SignalProvider` interface: `fetchProspects(segment) → RawProspect[]`. v1 = one
  adapter; data normalized into `prospects`/`signals`. Provider field names never leak
  into the domain model.
- `IntentScorer` interface. v1 = transparent rules (sum of `score_contribution` +
  recency). v2 = the same interface implemented by the Python service. No caller
  changes when swapped.
- **Feedback loop:** `lead_feedback` + campaign outcomes captured now, used in v2.

---

## Cross-cutting concerns

- **Auth:** JWT access + refresh (refresh in httpOnly cookie), argon2 hashes.
- **Authorization:** `OrgGuard` (membership check) + `RolesGuard` (Admin-only for
  invites/billing/sending config). Org context injected per request → RLS session var.
- **Validation:** Zod schemas from `src/shared` at the controller boundary.
- **API:** `/api/v1`, cursor pagination for the prospect inbox, consistent error
  envelope, request ids.
- **Jobs:** Redis + BullMQ (ingestion, generation, dispatch, webhooks, rescore).
- **Observability:** pino structured logs, OpenTelemetry, Sentry, audit log on
  sends/approvals/member changes.
- **Config/secrets:** 12-factor; ESP/provider keys in a secrets manager.

---

## Infrastructure

- **DB:** managed Postgres (Neon/RDS/Supabase); Prisma migrations in CI.
- **Cache/queue:** managed Redis.
- **Hosting:** containerized NestJS (Fly.io/Render/ECS); separate `web` and `worker`
  processes from the same image.
- **Local dev:** `docker-compose.yml` (Postgres + Redis); see `README.md`.

---

## Phased delivery

| Phase | Deliverable |
|---|---|
| **0 — Foundation** | Monorepo-ready skeleton, Postgres+Prisma+RLS, auth, orgs+memberships, Docker/CI **(this scaffold)** |
| **1 — Vertical slice** | ICP persist + prediction → ingest via 1 provider → inbox list/detail/status/feedback |
| **2 — Discover→Act seam** | Seed campaign from ICP, `campaign_prospects`, editable sequences |
| **3 — Approval + sending** | Generation, approval queue, ESP adapter, dispatch worker, caps + suppression, webhooks |
| **4 — Settings & scale** | Team/seats/invites, sending profiles, pagination/search/bulk, audit log |
| **5 — Moat (v2)** | Python scoring service; rescore from accumulated feedback + outcomes |
| *(deferred)* | CRM OAuth + sync; proprietary crawlers; autonomous sending |

---

## Top risks

1. **Double-sends** — idempotency + outbox in the dispatch worker.
2. **Cross-tenant leakage** — RLS is the backstop, not app-layer `WHERE` alone.
3. **Provider lock-in / data quality** — the adapter interface protects you.
4. **Scoring credibility** — keep the score explainable (`score_contribution`).
5. **Type drift** — enforce the shared package; CI checks the FE builds against it.
