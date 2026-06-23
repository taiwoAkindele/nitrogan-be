import { Injectable } from "@nestjs/common";
import { Company, IntentLabel, Prisma, ProspectStatus } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { SegmentsService } from "./segments.service";
import {
  INTENT_TRIGGER_OPTIONS,
  SIZE_BANDS,
  TECH_CATALOG,
} from "./taxonomy";
import {
  OptionsView,
  PreviewInputDto,
  PreviewResultView,
  RunResultView,
} from "../shared/discovery.schema";

interface Icp {
  industries?: string[];
  geographies?: string[];
  companySizeMin?: number;
  companySizeMax?: number;
}

// Cap materialized prospects per run: a broad ICP can match millions, but an
// inbox is for human triage — a few hundred high-fit leads is the useful unit,
// and it keeps the run fast and idempotent re-runs cheap.
const RUN_LIMIT = 200;
const SAMPLE_SIZE = 8;
// The pool is static reference data, so options rarely change — cache the
// expensive distinct-value aggregations rather than scan ~71M rows per request.
const OPTIONS_TTL_MS = 60 * 60 * 1000;

@Injectable()
export class DiscoveryService {
  private optionsCache: { at: number; data: OptionsView } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly segments: SegmentsService,
  ) {}

  /**
   * Builder reference data. Industries/countries are derived from the *actual*
   * pool (not a hand-authored list) so the builder only ever offers values that
   * can match. Computed via GROUP BY — a heavy aggregate over the whole pool —
   * hence the in-memory cache above. Tech/intent come from the product catalog
   * (no column for them in the dataset yet; estimate-only until enrichment).
   */
  async options(): Promise<OptionsView> {
    if (this.optionsCache && Date.now() - this.optionsCache.at < OPTIONS_TTL_MS) {
      return this.optionsCache.data;
    }
    // Raw GROUP BY (not Prisma groupBy) keeps the count as a single SQL pass;
    // LIMIT 300 trims the long tail of rare industries/countries the builder
    // would never surface anyway.
    const [industries, geographies] = await Promise.all([
      this.prisma.$queryRaw<{ value: string; count: bigint }[]>`
        SELECT industry AS value, COUNT(*)::bigint AS count
        FROM companies WHERE industry IS NOT NULL
        GROUP BY industry ORDER BY count DESC LIMIT 300`,
      this.prisma.$queryRaw<{ value: string; count: bigint }[]>`
        SELECT country AS value, COUNT(*)::bigint AS count
        FROM companies WHERE country IS NOT NULL
        GROUP BY country ORDER BY count DESC LIMIT 300`,
    ]);
    const data: OptionsView = {
      // count is a Postgres BIGINT → JS bigint; widen to number for JSON.
      industries: industries.map((r) => ({ value: r.value, count: Number(r.count) })),
      geographies: geographies.map((r) => ({ value: r.value, count: Number(r.count) })),
      sizeBands: SIZE_BANDS.map((b) => b.band),
      techCatalog: TECH_CATALOG,
      intentTriggers: INTENT_TRIGGER_OPTIONS,
    };
    this.optionsCache = { at: Date.now(), data };
    return data;
  }

  async preview(
    organizationId: string,
    input: PreviewInputDto,
  ): Promise<PreviewResultView> {
    // Preview powers the live builder, so it takes either a saved segment or the
    // in-progress ICP inline (before the user has saved anything).
    const icp = input.segmentId
      ? await this.segments.get(organizationId, input.segmentId)
      : input;

    const industries = (icp.industries ?? []).map((s) => s.toLowerCase()).filter(Boolean);
    const geographies = (icp.geographies ?? []).map((s) => s.toLowerCase()).filter(Boolean);

    // With no industry or geography there is no audience — short-circuit instead
    // of running an unbounded COUNT over the entire ~71M-row pool.
    if (!industries.length && !geographies.length) {
      return { reach: 0, leadsPerWeek: 0, confidence: 0, sample: [] };
    }

    const where = this.buildWhere(icp);
    const [reach, rows] = await Promise.all([
      this.prisma.company.count({ where }),
      // No behavioral ranking signal exists yet, so "top" = most recently founded
      // as a rough freshness proxy; replaced by real signal scoring in M3.
      this.prisma.company.findMany({
        where,
        take: SAMPLE_SIZE,
        orderBy: [{ foundedYear: { sort: "desc", nulls: "last" } }],
      }),
    ]);

    // Heuristic until real intent data exists: more specified dimensions ⇒ a
    // tighter, more confident audience. Deliberately capped and labeled an
    // estimate so it never reads as a hard behavioral score (Brief §2.4).
    const dims =
      (industries.length ? 1 : 0) +
      (geographies.length ? 1 : 0) +
      (icp.companySizeMin || icp.companySizeMax ? 1 : 0);
    const confidence = reach === 0 ? 0 : Math.min(95, 55 + dims * 12);
    // Rough deliverable cadence from total reach (≈1 lead per 200 matched);
    // a placeholder until campaign throughput is real.
    const leadsPerWeek = reach === 0 ? 0 : Math.max(1, Math.min(50, Math.round(reach / 200)));

    return {
      reach,
      leadsPerWeek,
      confidence,
      sample: rows.map((c) => ({
        id: c.id,
        name: c.name,
        website: c.website,
        industry: c.industry,
        country: c.country,
        sizeBand: c.sizeBand,
        fitScore: this.fitScore(c),
      })),
    };
  }

  async run(organizationId: string, segmentId: string): Promise<RunResultView> {
    // Resolve through the org-scoped service so a foreign/unknown segment 404s
    // before we touch the global pool.
    const seg = await this.segments.get(organizationId, segmentId);
    const where = this.buildWhere(seg);

    // `matched` is the true audience size; we only materialize the top RUN_LIMIT
    // of it into the inbox (see cap rationale above).
    const [matched, companies] = await Promise.all([
      this.prisma.company.count({ where }),
      this.prisma.company.findMany({
        where,
        take: RUN_LIMIT,
        orderBy: [{ foundedYear: { sort: "desc", nulls: "last" } }],
      }),
    ]);

    // Copy global Company rows into tenant Prospects. Many Prospect fields are
    // required, so we map with safe fallbacks; externalSource/externalId carry
    // the PDL identity for idempotent re-runs (see skipDuplicates below).
    const data: Prisma.ProspectCreateManyInput[] = companies.map((c) => {
      const score = this.fitScore(c);
      return {
        organizationId,
        segmentId,
        companyName: c.name,
        industry: c.industry ?? "unknown",
        employeeCount: c.employeeMin ?? 0,
        employeeRange: c.sizeBand ?? "unknown",
        location:
          [c.locality, c.region, c.country].filter(Boolean).join(", ") ||
          c.country ||
          "unknown",
        websiteUrl: c.website ?? "",
        description: `${c.industry ?? "Company"}${c.country ? ` in ${c.country}` : ""}`,
        intentScore: score,
        intentLabel: this.label(score),
        status: ProspectStatus.new,
        externalSource: "pdl",
        externalId: c.externalId,
      };
    });

    // forOrg sets the RLS GUC so the inserts pass the org_isolation WITH CHECK.
    // skipDuplicates + the @@unique([org, externalSource, externalId]) make a
    // re-run additive (only genuinely new prospects are inserted).
    const added = await this.prisma.forOrg(organizationId, async (tx) => {
      const res = await tx.prospect.createMany({ data, skipDuplicates: true });
      await tx.discoveryRun.create({
        data: { organizationId, segmentId, matched, added: res.count },
      });
      return res.count;
    });

    return { matched, added };
  }

  // ── helpers ─────────────────────────────────────────

  private buildWhere(icp: Icp): Prisma.CompanyWhereInput {
    const where: Prisma.CompanyWhereInput = {};
    // Stored industry/country are lowercased at ingest; lowercase the ICP values
    // so matching is case-insensitive without a functional index.
    const industries = (icp.industries ?? []).map((s) => s.toLowerCase()).filter(Boolean);
    const countries = (icp.geographies ?? []).map((s) => s.toLowerCase()).filter(Boolean);
    if (industries.length) where.industry = { in: industries };
    if (countries.length) where.country = { in: countries };

    const and: Prisma.CompanyWhereInput[] = [];
    const { companySizeMin: min, companySizeMax: max } = icp;
    // Range overlap, not containment: a company counts if its [min,max] employee
    // band intersects the ICP's [min,max]. employeeMax IS NULL = the open-ended
    // "10001+" band, which always satisfies the lower bound.
    if (typeof max === "number") and.push({ employeeMin: { lte: max } });
    if (typeof min === "number")
      and.push({ OR: [{ employeeMax: null }, { employeeMax: { gte: min } }] });
    if (and.length) where.AND = and;
    return where;
  }

  /**
   * Transparent ICP-**fit** score (not behavioral intent). Every candidate
   * already matches the firmographics (base 70); the rest rewards data
   * completeness as a proxy for "reachable/actionable" until real signals exist.
   */
  private fitScore(c: Company): number {
    let score = 70;
    if (c.website) score += 6; // contactable
    if (c.linkedinUrl) score += 6; // enrichable
    if (c.foundedYear) score += 4; // better-known record
    if (c.sizeBand) score += 4; // confirmed size match
    return Math.min(95, score);
  }

  private label(score: number): IntentLabel {
    if (score >= 80) return IntentLabel.High;
    if (score >= 65) return IntentLabel.Medium;
    return IntentLabel.Low;
  }
}
