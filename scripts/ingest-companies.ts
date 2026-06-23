/**
 * Ingest the PDL free company dataset (gzip CSV) into the global `companies` pool.
 *
 *   npx ts-node scripts/ingest-companies.ts [path]
 *
 * Env:
 *   PDL_DATASET_PATH   default ./free_company_dataset.csv.zip (gzip despite ".zip")
 *   INGEST_COUNTRIES   comma list to filter (e.g. "nigeria,kenya,..."). Empty = ALL.
 *                      Dev loads all ~71M; prod sets this to the target markets.
 *
 * Re-runnable: upserts via `skipDuplicates` on the unique external_id.
 */
import { createReadStream } from "node:fs";
import { createGunzip } from "node:zlib";
import { createInterface } from "node:readline";
import { PrismaClient, Prisma } from "@prisma/client";

const prisma = new PrismaClient();

const PATH =
  process.argv[2] ?? process.env.PDL_DATASET_PATH ?? "./free_company_dataset.csv.zip";
const BATCH = 5000; // 12 cols × 5000 = 60k bind params (< Postgres 65535 limit)
const COUNTRIES =
  process.env.INGEST_COUNTRIES?.split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean) ?? null;

// PDL size bands → numeric [min, max] for range-overlap matching.
const SIZE_BANDS: Record<string, [number, number | null]> = {
  "1-10": [1, 10],
  "11-50": [11, 50],
  "51-200": [51, 200],
  "201-500": [201, 500],
  "501-1000": [501, 1000],
  "1001-5000": [1001, 5000],
  "5001-10000": [5001, 10000],
  "10001+": [10001, null],
};

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else q = false;
      } else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") {
      out.push(cur);
      cur = "";
    } else cur += c;
  }
  out.push(cur);
  return out;
}

const clean = (s: string | undefined): string | null => {
  const t = s?.trim();
  return t ? t : null;
};
const lower = (s: string | undefined): string | null => clean(s)?.toLowerCase() ?? null;

async function main() {
  const rl = createInterface({
    input: createReadStream(PATH).pipe(createGunzip()),
    crlfDelay: Infinity,
  });

  let isHeader = true;
  let seen = 0;
  let kept = 0;
  let inserted = 0;
  let skipped = 0;
  let batch: Prisma.CompanyCreateManyInput[] = [];

  const flush = async () => {
    if (!batch.length) return;
    const res = await prisma.company.createMany({
      data: batch,
      skipDuplicates: true,
    });
    inserted += res.count;
    batch = [];
  };

  console.log(
    `Ingesting from ${PATH} — countries: ${COUNTRIES ? COUNTRIES.join(", ") : "ALL"}`,
  );

  for await (const line of rl) {
    if (isHeader) {
      isHeader = false;
      continue;
    }
    seen++;
    // header order: country,founded,id,industry,linkedin_url,locality,name,region,size,website
    const f = parseCsvLine(line);
    if (f.length !== 10) {
      skipped++;
      continue;
    }
    const [country, founded, id, industry, linkedin, locality, name, region, size, website] = f;

    const externalId = clean(id);
    const cleanName = clean(name);
    if (!externalId || !cleanName) {
      skipped++;
      continue;
    }

    const c = lower(country);
    if (COUNTRIES && (!c || !COUNTRIES.includes(c))) {
      skipped++;
      continue;
    }

    const band = clean(size);
    const bounds = band ? SIZE_BANDS[band] : undefined;
    const yr = clean(founded);

    batch.push({
      externalId,
      name: cleanName,
      website: clean(website),
      linkedinUrl: clean(linkedin),
      industry: lower(industry),
      sizeBand: bounds ? band : null,
      employeeMin: bounds ? bounds[0] : null,
      employeeMax: bounds ? bounds[1] : null,
      country: c,
      region: lower(region),
      locality: lower(locality),
      foundedYear: yr && /^\d{4}$/.test(yr) ? Number(yr) : null,
    });
    kept++;

    if (batch.length >= BATCH) await flush();
    if (seen % 1_000_000 === 0)
      console.log(`  …${(seen / 1e6).toFixed(0)}M read · ${kept} kept · ${inserted} inserted`);
  }

  await flush();
  console.log(
    `Done. read=${seen} kept=${kept} inserted=${inserted} skipped=${skipped}`,
  );
  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});
