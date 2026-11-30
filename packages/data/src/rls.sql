-- roles
-- application runtime role — used by TenantScope transactions via SET LOCAL
CREATE ROLE app_user WITH LOGIN PASSWORD 'local_dev_only' NOSUPERUSER NOCREATEDB NOCREATEROLE;
-- migration role — privileged DDL runner with RLS bypass for sweeps and migrations
CREATE ROLE migrator WITH LOGIN PASSWORD 'local_dev_only' NOSUPERUSER NOCREATEDB NOCREATEROLE BYPASSRLS;
-- tenant isolation policy template — applied per table X
-- Each tenant-scoped table enables RLS and enforces tenant_id = current_setting('app.tenant_id', true)
-- fail-closed: current_setting returns NULL when unset, matching zero rows
/* TEMPLATE FOR EACH TENANT TABLE X:
      ALTER TABLE X ENABLE ROW LEVEL SECURITY;
      DROP POLICY IF EXISTS tenant_isolation ON X;
      CREATE POLICY tenant_isolation ON X USING (tenant_id = current_setting('app.tenant_id', true)) WITH CHECK (tenant_id = current_setting('app.tenant_id', true));
      REVOKE ALL ON X FROM PUBLIC;
      GRANT SELECT, INSERT, UPDATE, DELETE ON X TO app_user;
      */
-- audit_events is append-only: revoke mutating privileges from app_user
REVOKE UPDATE, DELETE ON audit_events FROM app_user;
GRANT INSERT, SELECT ON audit_events TO app_user;
-- platform_migrations ledger: public has no access, app_user can read/insert, migrator has full control
REVOKE ALL ON platform_migrations FROM PUBLIC;
GRANT SELECT, INSERT ON platform_migrations TO app_user;
GRANT ALL ON platform_migrations TO migrator;
-- RLS helpers and invariants
-- app.tenant_id is the sole RLS setting key; SET LOCAL inside transaction only
-- pool literals fixed: max 20, idle_timeout 30, connect_timeout 10, max_lifetime 600
-- never interpolate values; only validated identifiers after regex check
-- setting isolation verified via ISOLATION_CHECK_QUERY
-- connection.ts createPool and withTenant enforce the SET LOCAL pattern
-- verify with: pnpm exec tsx packages/data/test/verify-rls-template.ts
-- end of rls.sql
