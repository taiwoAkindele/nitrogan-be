-- Row-Level Security policies for Nitrogan.
--
-- SCOPE DECISION: RLS is enforced on tenant *data* tables only. The identity /
-- onboarding tables (memberships, invitations) are intentionally NOT under RLS,
-- because they're accessed in cross-org / pre-membership ways that org-scoped
-- RLS cannot allow:
--   * at login/register/accept, buildSession() lists a user's memberships across
--     ALL their workspaces (org-scoped RLS would return none);
--   * accept-invite looks up an invitation by its secret token BEFORE the user
--     belongs to any org (org-scoped RLS would hide it).
-- Those tables are isolated at the application layer instead (every query filters
-- by organizationId, and OrgGuard verifies active membership).
--
-- Apply AFTER `prisma migrate deploy` (which creates the tables):
--   npx prisma db execute --file ./prisma/rls.sql --schema ./prisma/schema.prisma
--
-- How it works:
--   PrismaService.forOrg(orgId) runs `set_config('app.current_org', <uuid>, true)`
--   inside a transaction before issuing queries. The policies below restrict
--   every tenant-data table to rows whose organization_id matches that GUC. A
--   query that forgets to filter by org therefore returns nothing across tenants
--   -- the backstop behind application-level scoping.
--
-- IMPORTANT: every service that touches a data table listed below MUST go through
--   PrismaService.forOrg(organizationId, ...), or its queries will see no rows
--   (the GUC is unset by default). Wire this in as each Phase 1+ data module ships.
--
-- NOTE: the role in the app's DATABASE_URL must NOT be a superuser and must NOT
--   have BYPASSRLS, or these policies are ignored. Run migrations as the owner
--   (neondb_owner); run the app as a dedicated non-bypass role (app_user).

CREATE OR REPLACE FUNCTION current_org() RETURNS uuid AS $$
  SELECT NULLIF(current_setting('app.current_org', true), '')::uuid;
$$ LANGUAGE sql STABLE;

-- ── Tenant DATA tables: RLS enforced ──────────────────────────────────
DO $$
DECLARE
  t text;
  org_tables text[] := ARRAY[
    'icp_segments',
    'prospects',
    'campaigns',
    'messages',
    'sending_profiles',
    'suppression_list',
    'integrations',
    'discovery_runs'
  ];
  -- NOTE: `companies` is global reference data (the ingested PDL pool), shared
  -- across tenants — intentionally NOT under RLS.
BEGIN
  FOREACH t IN ARRAY org_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', t);
    EXECUTE format('DROP POLICY IF EXISTS org_isolation ON %I;', t);
    EXECUTE format(
      'CREATE POLICY org_isolation ON %I USING (organization_id = current_org()) WITH CHECK (organization_id = current_org());',
      t
    );
  END LOOP;
END $$;

-- ── Identity / onboarding tables: RLS intentionally OFF ────────────────
-- Explicitly undo any earlier enablement so re-running this file is idempotent.
DO $$
DECLARE
  t text;
  identity_tables text[] := ARRAY['memberships', 'invitations'];
BEGIN
  FOREACH t IN ARRAY identity_tables LOOP
    EXECUTE format('DROP POLICY IF EXISTS org_isolation ON %I;', t);
    EXECUTE format('ALTER TABLE %I NO FORCE ROW LEVEL SECURITY;', t);
    EXECUTE format('ALTER TABLE %I DISABLE ROW LEVEL SECURITY;', t);
  END LOOP;
END $$;

-- Child tables (signals, personas, firmographics, lead_feedback, sequence_steps,
-- campaign_prospects) have no organization_id of their own; they inherit
-- isolation transitively via their parent's organization_id and FK cascade. Add
-- direct policies here if you later denormalize organization_id onto them for
-- hot-path queries.
