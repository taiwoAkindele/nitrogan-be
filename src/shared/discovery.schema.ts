import { z } from "zod";

// ── ICP segments ──────────────────────────────────────
// industries/geographies carry the real PDL `industry`/`country` values the
// builder selected (sourced from DiscoveryService.options), so matching is direct.

export const SegmentInputSchema = z.object({
  name: z.string().min(1).max(200),
  industries: z.array(z.string()).default([]),
  geographies: z.array(z.string()).default([]),
  companySizeMin: z.number().int().min(0),
  companySizeMax: z.number().int().min(0),
  techIds: z.array(z.string()).default([]),
  intentTriggers: z.record(z.string(), z.boolean()).default({}),
});
export type SegmentInputDto = z.infer<typeof SegmentInputSchema>;

export const SegmentUpdateSchema = SegmentInputSchema.partial();
export type SegmentUpdateDto = z.infer<typeof SegmentUpdateSchema>;

// ── Discovery ─────────────────────────────────────────
// Preview accepts a saved segment id OR an inline ICP (for the live builder).

export const PreviewInputSchema = z.object({
  segmentId: z.string().uuid().optional(),
  industries: z.array(z.string()).optional(),
  geographies: z.array(z.string()).optional(),
  companySizeMin: z.number().int().min(0).optional(),
  companySizeMax: z.number().int().min(0).optional(),
});
export type PreviewInputDto = z.infer<typeof PreviewInputSchema>;

export const RunInputSchema = z.object({
  segmentId: z.string().uuid(),
});
export type RunInputDto = z.infer<typeof RunInputSchema>;

// ── Prospects (Sales Inbox) ───────────────────────────

export const PROSPECT_STATUSES = ["new", "saved", "active", "archive"] as const;

export const ProspectQuerySchema = z.object({
  status: z.enum(PROSPECT_STATUSES).optional(),
  search: z.string().trim().optional(),
  sort: z.enum(["intent", "company"]).default("intent"),
  page: z.coerce.number().int().min(1).default(1),
  // Cap matches the discovery RUN_LIMIT so the inbox can load a full run in one
  // page (it filters/sorts client-side). Larger orgs need server-driven paging.
  pageSize: z.coerce.number().int().min(1).max(200).default(25),
});
export type ProspectQueryDto = z.infer<typeof ProspectQuerySchema>;

export const ProspectStatusSchema = z.object({
  status: z.enum(PROSPECT_STATUSES),
});
export type ProspectStatusDto = z.infer<typeof ProspectStatusSchema>;

export const FeedbackSchema = z.object({
  verdict: z.enum(["good", "bad"]),
});
export type FeedbackDto = z.infer<typeof FeedbackSchema>;

// ── View contracts (shared with the FE) ───────────────

export interface SegmentView {
  id: string;
  name: string;
  industries: string[];
  geographies: string[];
  companySizeMin: number;
  companySizeMax: number;
  techIds: string[];
  intentTriggers: Record<string, boolean>;
  createdAt: string;
  updatedAt: string;
}

export interface FacetView {
  value: string;
  count: number;
}

export interface OptionsView {
  // Derived from the real Company pool (distinct values + counts).
  industries: FacetView[];
  geographies: FacetView[];
  sizeBands: string[];
  // Product catalogs (not in the dataset) — estimate-only until enrichment.
  techCatalog: { id: string; name: string; category: string }[];
  intentTriggers: { id: string; title: string; description: string }[];
}

export interface CompanySampleView {
  id: string;
  name: string;
  website: string | null;
  industry: string | null;
  country: string | null;
  sizeBand: string | null;
  fitScore: number;
}

export interface PreviewResultView {
  reach: number;
  leadsPerWeek: number;
  confidence: number;
  sample: CompanySampleView[];
}

export interface RunResultView {
  matched: number;
  added: number;
}

export interface ProspectView {
  id: string;
  companyName: string;
  industry: string;
  location: string;
  employeeCount: number;
  employeeRange: string;
  websiteUrl: string;
  description: string;
  intentScore: number;
  intentLabel: "High" | "Medium" | "Low";
  status: (typeof PROSPECT_STATUSES)[number];
  segmentId: string | null;
  createdAt: string;
}

export interface PaginatedProspects {
  items: ProspectView[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface ProspectDetailView extends ProspectView {
  signals: {
    id: string;
    type: string;
    title: string;
    description: string;
    scoreContribution: number;
    outreachAngle: string;
  }[];
  personas: { id: string; name: string; role: string; avatarUrl: string | null }[];
  firmographics: { id: string; label: string; value: string; highlight: boolean }[];
  feedback: "good" | "bad" | null;
}
