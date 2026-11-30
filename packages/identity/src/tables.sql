-- @fp/identity tables — Postgres 16
CREATE SCHEMA IF NOT EXISTS identity;

CREATE TABLE IF NOT EXISTS identity.tenants (
  tenant_id   text PRIMARY KEY CHECK (tenant_id ~ '^[a-z0-9][a-z0-9_-]{2,63}$'),
  kind        text NOT NULL CHECK (kind IN ('customer','client','visitor','internal')),
  name        text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 128),
  status      text NOT NULL CHECK (status IN ('active','past_due','restricted','cancelled','deleting')) DEFAULT 'active',
  deletion_state text NOT NULL CHECK (deletion_state IN ('none','requested','grace','deleting','verified')) DEFAULT 'none',
  residency   text NOT NULL CHECK (residency IN ('eu','us','unspecified')) DEFAULT 'unspecified',
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tenants_status ON identity.tenants(status);
CREATE INDEX IF NOT EXISTS idx_tenants_kind ON identity.tenants(kind);

CREATE TABLE IF NOT EXISTS identity.principals (
  principal_id text PRIMARY KEY CHECK (principal_id ~ '^[a-z0-9][a-z0-9_-]{2,63}$'),
  kind         text NOT NULL CHECK (kind IN ('user','api_key','service','visitor')),
  display_name text NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 128),
  email        text CHECK (email ~ '^[^@]+@[^@]+\.[^@]+$'),
  auth_method  text NOT NULL CHECK (auth_method IN ('password','passwordless','social','api_key','anonymous')),
  status       text NOT NULL CHECK (status IN ('active','suspended')) DEFAULT 'active',
  external_id  text UNIQUE,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_principals_email ON identity.principals(email) WHERE email IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_principals_external ON identity.principals(external_id) WHERE external_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS identity.memberships (
  principal_id text NOT NULL REFERENCES identity.principals(principal_id) ON DELETE CASCADE,
  tenant_id    text NOT NULL REFERENCES identity.tenants(tenant_id) ON DELETE CASCADE,
  role         text NOT NULL CHECK (role IN ('owner','admin','member','viewer')),
  granted_by   text NOT NULL REFERENCES identity.principals(principal_id),
  granted_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (principal_id, tenant_id)
);
CREATE INDEX IF NOT EXISTS idx_memberships_tenant ON identity.memberships(tenant_id);
CREATE INDEX IF NOT EXISTS idx_memberships_principal ON identity.memberships(principal_id);

CREATE TABLE IF NOT EXISTS identity.api_keys (
  prefix        text PRIMARY KEY CHECK (prefix ~ '^[a-z0-9]{8}$'),
  tenant_id     text NOT NULL REFERENCES identity.tenants(tenant_id) ON DELETE CASCADE,
  hashed_secret text NOT NULL,
  scopes        text[] NOT NULL DEFAULT '{}',
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_used_at  timestamptz,
  revoked_at    timestamptz,
  created_by    text NOT NULL REFERENCES identity.principals(principal_id)
);
CREATE INDEX IF NOT EXISTS idx_api_keys_tenant ON identity.api_keys(tenant_id);

CREATE TABLE IF NOT EXISTS identity.impersonation_grants (
  grant_id     text PRIMARY KEY,
  operator_id  text NOT NULL REFERENCES identity.principals(principal_id),
  tenant_id    text NOT NULL REFERENCES identity.tenants(tenant_id) ON DELETE CASCADE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz NOT NULL,
  ended_at     timestamptz,
  forbidden_actions text[] NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_impersonation_tenant ON identity.impersonation_grants(tenant_id);
CREATE INDEX IF NOT EXISTS idx_impersonation_operator ON identity.impersonation_grants(operator_id);
CREATE INDEX IF NOT EXISTS idx_impersonation_expires ON identity.impersonation_grants(expires_at) WHERE ended_at IS NULL;

CREATE TABLE IF NOT EXISTS identity.acct_docs (
  kind  text NOT NULL CHECK (kind IN ('user','challenge','session','reset') OR kind LIKE 'tk-%'),
  id    text NOT NULL,
  owner text NOT NULL,
  body  jsonb NOT NULL,
  PRIMARY KEY (kind, id)
);
CREATE INDEX IF NOT EXISTS idx_acct_docs_owner ON identity.acct_docs(kind, owner);
