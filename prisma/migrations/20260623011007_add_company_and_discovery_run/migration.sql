-- CreateTable
CREATE TABLE "companies" (
    "id" UUID NOT NULL,
    "external_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "website" TEXT,
    "linkedin_url" TEXT,
    "industry" TEXT,
    "size_band" TEXT,
    "employee_min" INTEGER,
    "employee_max" INTEGER,
    "country" TEXT,
    "region" TEXT,
    "locality" TEXT,
    "founded_year" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "companies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "discovery_runs" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "segment_id" UUID NOT NULL,
    "matched" INTEGER NOT NULL,
    "added" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "discovery_runs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "companies_external_id_key" ON "companies"("external_id");

-- CreateIndex
CREATE INDEX "companies_country_industry_idx" ON "companies"("country", "industry");

-- CreateIndex
CREATE INDEX "companies_industry_idx" ON "companies"("industry");

-- CreateIndex
CREATE INDEX "companies_employee_min_employee_max_idx" ON "companies"("employee_min", "employee_max");

-- CreateIndex
CREATE INDEX "discovery_runs_organization_id_idx" ON "discovery_runs"("organization_id");

-- AddForeignKey
ALTER TABLE "discovery_runs" ADD CONSTRAINT "discovery_runs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discovery_runs" ADD CONSTRAINT "discovery_runs_segment_id_fkey" FOREIGN KEY ("segment_id") REFERENCES "icp_segments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
