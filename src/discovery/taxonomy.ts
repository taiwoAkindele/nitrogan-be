/**
 * Product-defined builder catalogs that are NOT present in the company dataset.
 *
 * Industries and geographies are derived from the real `Company` data at runtime
 * (see DiscoveryService.options) — the builder selects actual PDL industry/country
 * values, so matching needs no mapping. Tech and intent triggers, however, have no
 * column in the dataset; they are product concepts shown in the builder as
 * **estimate-only** until the enrichment layer (M3) populates real signals from
 * free sources (homepage tech detection, public ATS boards, GDELT/news).
 */

export interface TechItem {
  id: string;
  name: string;
  category: string;
}

export const TECH_CATALOG: TechItem[] = [
  { id: "1", name: "Stripe", category: "Payment Processing" },
  { id: "2", name: "WhatsApp API", category: "Communication" },
  { id: "3", name: "Paystack", category: "Payment Processing" },
  { id: "4", name: "Flutterwave", category: "Payment Processing" },
  { id: "5", name: "Twilio", category: "Communication" },
  { id: "6", name: "Segment", category: "Analytics" },
];

export interface IntentTrigger {
  id: string;
  title: string;
  description: string;
}

export const INTENT_TRIGGER_OPTIONS: IntentTrigger[] = [
  { id: "recent-funding", title: "Recent Funding", description: "Series A/B in last 6 months" },
  { id: "hiring-spikes", title: "Hiring Spikes", description: "Sales & Operations focus" },
  { id: "market-expansion", title: "Market Expansion", description: "New regional office announcements" },
];

/** The fixed PDL size bands, smallest→largest, for the builder's size control. */
export const SIZE_BANDS = [
  { band: "1-10", min: 1, max: 10 },
  { band: "11-50", min: 11, max: 50 },
  { band: "51-200", min: 51, max: 200 },
  { band: "201-500", min: 201, max: 500 },
  { band: "501-1000", min: 501, max: 1000 },
  { band: "1001-5000", min: 1001, max: 5000 },
  { band: "5001-10000", min: 5001, max: 10000 },
  { band: "10001+", min: 10001, max: null },
] as const;
