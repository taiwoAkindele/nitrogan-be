-- Row-Level Security policies for Nitrogan.
--
-- Apply AFTER `prisma migrate deploy` (which creates the tables):
--   psql "$DATABASE_URL" -f prisma/rls.sql
--
-- How it works:
--   PrismaService.forOrg(orgId) runs `SET LOCAL app.current_org = '<uuid>'`
--   inside a transaction before issuing queries. These policies restrict every
--   tenant-scoped table to rows whose organization_id matches that GUC. A query
--   that forgets to filter by org therefore returns nothing across tenants —
--   the backstop behind the application-level scoping.
--
-- NOTE: the role used by the app (DATABASE_URL) must NOT be a superuser and must
--   NOT have BYPASSRLS, or these policies are ignored.

CREATE OR REPLACE FUNCTION current_org() RETURNS uuid AS $$
  SELECT NULLIF(current_setting('app.current_org', true), '')::uuid;
$$ LANGUAGE sql STABLE;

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
    'invitations',
    'memberships'
  ];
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

-- Child tables (signals, personas, firmographics, lead_feedback, sequence_steps,
-- campaign_prospects) have no organization_id of their own; they inherit
-- isolation transitively via their parent's organization_id and FK cascade. Add
-- direct policies here if you later denormalize organization_id onto them for
-- hot-path queries.
