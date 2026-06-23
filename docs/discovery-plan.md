# Discovery → Review — Backend Plan (Doro-BE)

> Backend half of the "Discovery vertical slice on real data" feature. The frontend
> half lives in `Doro-FE/docs/discovery-plan.md`. The **API contract** section below
> is shared between the two and must stay in sync.

## Context

Nitrogan's loop is **Discover → Review → Act**. Only auth + orgs are backed by a real
API today; the product surfaces run on mock fixtures. This feature wires the first
vertical slice — **Discover → save segment → Inbox shows real prospects** — onto real
company data.

Data source: the free **People Data Labs (PDL) Free Company Dataset** (CC BY 4.0,
~9M companies: name, website, **industry, size band, country/locality**, founded,
LinkedIn URL). This makes the **firmographic** ICP dimensions genuinely matchable.
**Technographics and intent signals are not in the dataset** → they ship as a
best-effort/enrichment layer (real later via Wappalyzer + GDELT/news). The scoring we
expose now is an honest **ICP-fit score**, not behavioral intent.

## Data architecture

A **global Company pool** is kept separate from per-tenant **Prospects**:

| Model | Scope | RLS | Role |
|---|---|---|---|
| `Company` (NEW) | global | OFF | the shared PDL firmographic pool |
| `Prospect` (exists) | org | ON | a tenant's discovered subset (status, fit score, segmentId) |
| `IcpSegment` (exists) | org | ON | the saved ICP (table already migrated) |
| `DiscoveryRun` (NEW) | org | ON | provenance for each run (segment, counts, ts) |

- Never duplicate the pool per org — `discovery/run` **copies** the top-N matched
  `Company` rows into `Prospect`.
- Idempotent re-runs via the existing `Prospect @@unique([organizationId,
  externalSource, externalId])` with `externalSource = "pdl"`, `externalId = <pdl id>`.

### Dataset profile (measured) & ingest scope
The PDL dataset is **~71M companies** (not ~9M). Coverage skews US/UK/India/France/
Brazil; **78% are 1–10 employees**. African coverage is real and usable — Nigeria 105k,
Kenya 51k, South Africa 384k, Ghana 27k, Egypt 78k, Tanzania 12k, Ethiopia 8k, Rwanda 5k
(~670k total) — so the African-focused ICP defaults return real matches.

- **Dev** ingests the **full ~71M** into local Docker (~35–45 GB; 248 GB free). Heavy
  `COUNT`s on very broad ICPs are mitigated by indexes (fallback: Postgres row estimates).
- **Prod** ingests only the target markets via `INGEST_COUNTRIES` (the African set) — far
  smaller/faster/cheaper; the app code is identical, only row volume differs.

### Options are data-derived (no hand-authored taxonomy)
There is **no mapping layer**. The builder's **industries and geographies are derived
from the real `Company` data** (`discovery/options` runs `GROUP BY industry|country`,
cached) so the builder only offers values that can match, and the segment stores the
**actual PDL `industry`/`country` strings** — matching is then a direct `IN` (+ size-band
overlap). `src/discovery/taxonomy.ts` holds only the **product-defined catalogs not in
the dataset** (tech + intent triggers), shown in the builder as **estimate-only** until
enrichment (below).

## Schema changes & migration

`prisma/schema.prisma`:
- `Company` — `id`, `externalId` (pdl id, unique), `name`, `website`, `industry`,
  `sizeBand`, `employeeMin`/`employeeMax` (normalized from band), `country`,
  `locality`, `linkedinUrl`, `foundedYear`. Index `(industry, country)`,
  `(employeeMin, employeeMax)`.
- `DiscoveryRun` — `id`, `organizationId`, `segmentId`, `matched` (count), `added`
  (count), `createdAt`.

Migration `add_company_pool` — **show the SQL plan before running** (per CLAUDE.md).
After migrating: update `prisma/rls.sql` to add `discovery_runs` to the org-scoped RLS
list and **leave `companies` out** (global), then re-apply `rls.sql`.

## Ingestion (ops, not an API)

- `scripts/ingest-companies.ts` (ts-node), `npm run ingest:companies`.
- Streams the PDL CSV/JSON, **filters to target industries/countries** (config-driven —
  default: builder catalog + African markets) to keep the pool lean, normalizes via the
  taxonomy layer, batch-`upsert`s into `Company`.
- Dataset file is downloaded once and **not committed**; document the download +
  optional `PDL_DATASET_PATH` env var in `README.md`. (I won't touch `.env`.)

## Modules

Mirror the **members module** pattern: `@Controller({ path: "org/:slug/…", version:
"1" })`, `@UseGuards(JwtAuthGuard, OrgGuard)`, `@CurrentOrg()`, Zod schemas in
`src/shared`, `@ResponseMessage(...)`, and **every org-scoped query goes through
`PrismaService.forOrg(orgId, tx => …)`** — these tables are under RLS (unlike
members/invitations). This is the first real RLS-scoped data module; follow `rls.sql`.

- **`segments`** — ICP CRUD. `IcpSegmentSchema` (Zod) maps `BuilderState`:
  `companySizeRange ↔ companySizeMin/Max`, `selectedTechIds ↔ techIds`, `intentTriggers`
  JSON, `industries`/`geographies`/`name`.
- **`discovery`** — matching engine over `Company`:
  - `preview` — count + top-N sample + fit distribution (firmographic SQL: industry IN,
    country IN, employee range overlap; tech/intent are estimate-only for now).
  - `run` — materialize top-N matches → `Prospect` (status `new`, `segmentId`, fit
    score), record `DiscoveryRun`, dedupe.
  - `options` — builder reference data from the taxonomy layer.
- **`prospects`** — Sales Inbox data: list (status/search/sort + **pagination via the
  envelope `meta`**), detail (signals/personas/firmographics), status change, feedback.

### Scoring
`discovery` service computes a transparent **ICP-fit score** 0–100 from dimension
matches (industry/geo/size weighted; tech/intent contribute once enrichment exists) →
mapped to the existing `IntentLabel` (High/Med/Low). Labeled as fit, not intent.

## Shared API contract (keep in sync with the FE doc)

All responses use the standard envelope `{ success, data, message, meta? }`; errors
`{ success:false, statusCode, message, … }`. All routes under `/api/v1`.

| Method | Path | Body / query | Returns |
|---|---|---|---|
| GET | `/org/:slug/discovery/options` | — | `{ industries[], geographies[], techCatalog[], intentTriggers[] }` |
| POST | `/org/:slug/discovery/preview` | ICP or `{ segmentId }` | `{ reach, leadsPerWeek, confidence, sample: Company[], distribution }` |
| POST | `/org/:slug/discovery/run` | `{ segmentId }` | `{ matched, added }` |
| GET | `/org/:slug/segments` | — | `Segment[]` |
| POST | `/org/:slug/segments` | `SegmentInput` | `Segment` |
| GET | `/org/:slug/segments/:id` | — | `Segment` |
| PATCH | `/org/:slug/segments/:id` | `Partial<SegmentInput>` | `Segment` |
| DELETE | `/org/:slug/segments/:id` | — | `{ ok: true }` |
| GET | `/org/:slug/prospects` | `?status&search&sort&page&pageSize` | `Prospect[]` + `meta` |
| GET | `/org/:slug/prospects/:id` | — | `ProspectDetail` |
| PATCH | `/org/:slug/prospects/:id/status` | `{ status }` | `Prospect` |
| POST | `/org/:slug/prospects/:id/feedback` | `{ verdict }` | `{ ok: true }` |

`SegmentInput = { name, industries[], geographies[], companySizeMin, companySizeMax,
techIds[], intentTriggers: Record<string,boolean> }`.

## Enrichment (M3) — free tech & intent signals

Tech and intent have no column in the dataset, so they are enriched **per discovered
prospect** (small N — the ~200 materialized per run), never across the 71M pool:

- **Technographics** — fetch each prospect's `website` and fingerprint the homepage
  against the **open-source Wappalyzer rules** (self-hosted, free); cheap to detect the
  product's own catalog (Stripe/Paystack/Flutterwave/Twilio/Segment/WhatsApp).
- **Hiring spikes** — poll **public ATS boards** (Greenhouse
  `boards-api.greenhouse.io`, Lever `api.lever.co`, Ashby) by company — free, structured.
- **Funding / expansion** — **GDELT** (free news/events) + free news RSS (TechCabal,
  Disrupt Africa) with name matching; **SEC EDGAR** Form D for US.
- Each becomes a real `Signal` row (with `scoreContribution` + `outreachAngle`),
  upgrading the score from ICP-fit → true intent and powering "why this lead".

(Crunchbase has no usable free API; Apollo blocks the API on its free plan — both excluded.)

## Backend milestones

- **M1** — `Company` model + ingest; `segments` CRUD; `discovery/preview` + `options`.
- **M2** — `discovery/run` + `prospects` API (list/detail/status/feedback).
- **M3** — enrichment: intent signals (GDELT/news) + technographics (Wappalyzer) →
  real `Signal` rows; scoring upgraded fit → intent.
- **M4** — feedback→scoring loop using `LeadFeedback`.

## Verification

- `npm run ingest:companies` populates `Company` (sanity-count NG/KE fintech).
- `curl` `discovery/preview` → non-zero reach + sample for the default ICP.
- `discovery/run` creates `Prospect` rows; **two-org test** confirms RLS isolation.
- `prospects` list paginates; `npm run typecheck` + `npm run lint` clean.

## Risks & open questions

- African SME coverage may be thin → validate post-ingest; consider OpenCorporates
  supplement. Dataset is a static snapshot (no intent) → M3 adds freshness.
- Confirm PDL as the source; confirm ingest filter scope; confirm whether M3 is in this
  build or a follow-up.

---

## Build status — resume point (2026-06-23)

Paused mid-build (ingest stopped to free the machine). Resume here.

### Done
- **Migration applied**: `Company` + `DiscoveryRun` (`20260623011007_add_company_and_discovery_run`). `rls.sql` updated (discovery_runs added; companies stays global) but **not re-applied** — run `npx prisma db execute --file ./prisma/rls.sql --schema ./prisma/schema.prisma` when convenient.
- **Ingest**: `scripts/ingest-companies.ts` written + run; **~9M of ~71M** rows in `companies` (partial). Re-run to finish (additive, skipDuplicates):
  `npx ts-node scripts/ingest-companies.ts ./free_company_dataset.csv.zip`
  Source file still in repo root (`free_company_dataset.csv.zip`, gzip despite the name) — **delete after the full ingest** (external copy exists).
- **BE discovery feature** (typecheck+lint clean, uncommitted on `feat/discovery`): `src/discovery/{taxonomy,segments.service,segments.controller,discovery.service,discovery.controller,prospects.service,prospects.controller,discovery.module}.ts`, `src/shared/discovery.schema.ts`, registered in `app.module.ts`. Options are data-derived (GROUP BY industry/country, cached).
- **FE data layer** (typecheck+lint clean, uncommitted on `feat/discovery-fe`, branched off `feat/auth-password-flows`): `lib/query/keys.ts` (segments/discovery/prospects), `features/strategy/{api,hooks,types/discovery,utils/segment-mappers}.ts`, `features/leads/{api,hooks,types/api}.ts`.
- **FE component wiring** (typecheck+lint clean, uncommitted on `feat/discovery-fe`):
  - Lead Builder: `use-lead-builder-state.ts` (accepts `initial`), `lead-builder.tsx` (outer loader + inner: data-derived options, debounced live `useDiscoveryPreview`, Save-as-Draft, Run Discovery → toast + route to inbox), `firmographics-section.tsx` (searchable pickers for ~300 industries), `utils/segment-mappers.ts` (previewToStats / samplesToLeads), `api.ts` run uses `skipToast`.
  - Sales Inbox: `sales-inbox.tsx` on real data (list via `useProspects`, lazy detail via `useProspect`, status + bulk + feedback, loading/error/empty), `utils/map-prospect.ts` (API→mock shape so list pane/detail panel are reused), `api.ts` status accepts `skipToast` for bulk.

### Next (resume here)
1. **Finish ingest** (additive): `npx ts-node scripts/ingest-companies.ts ./free_company_dataset.csv.zip`, then **delete** `free_company_dataset.csv.zip` from the repo (external copy exists).
2. **Re-apply RLS**: `npx prisma db execute --file ./prisma/rls.sql --schema ./prisma/schema.prisma`.
3. **Smoke-test end-to-end** (run BE `start:dev` + FE `dev`): options/preview/run/prospects → build ICP → live numbers → Run Discovery → inbox shows real scored prospects → triage + rate. Optionally `npm run build` (FE) to catch SSR/prerender issues.
4. **Commit** BE (`feat/discovery`, incl. the migration) and FE (`feat/discovery-fe`) — code and docs as separate commits, no AI attribution trailer.

### Notes
- Nothing committed yet on either discovery branch. BE on `feat/discovery`, FE on `feat/discovery-fe`.
- FE `feat/discovery` (old) is stale (pre-envelope) — do NOT use it; use `feat/discovery-fe`.
- Prospects from a run have **no signals/personas/firmographics yet** (that's M3 enrichment) — the detail panel renders those sections empty, expected.
