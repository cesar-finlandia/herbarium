-- @fp/notify tables — NTF-02..06
CREATE TABLE IF NOT EXISTS notifications (
  notification_id   TEXT PRIMARY KEY,
  tenant_id         TEXT,
  recipient_principal_id TEXT,
  recipient_email   TEXT,
  category          TEXT NOT NULL CHECK (category IN ('security','billing_failure','data_deletion','quota','run_checkpoint','run_complete','engagement','product_change','marketing')),
  template          TEXT NOT NULL,
  template_version  INTEGER NOT NULL CHECK (template_version >= 1),
  variables_json    JSONB NOT NULL DEFAULT '{}'::jsonb,
  channel           TEXT NOT NULL CHECK (channel IN ('email','in_app','both')),
  state             TEXT NOT NULL CHECK (state IN ('queued','sent','bounced','complained','suppressed','read')) DEFAULT 'queued',
  caused_by_kind    TEXT CHECK (caused_by_kind IN ('run','charge','engagement','deletion','checkpoint')),
  caused_by_id      TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at           TIMESTAMPTZ,
  bounced_at        TIMESTAMPTZ,
  complained_at     TIMESTAMPTZ,
  read_at           TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_notifications_tenant ON notifications(tenant_id, created_at DESC) WHERE tenant_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON notifications(recipient_principal_id, created_at DESC) WHERE recipient_principal_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_notifications_caused ON notifications(caused_by_kind, caused_by_id) WHERE caused_by_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_notifications_state ON notifications(state);
CREATE INDEX IF NOT EXISTS idx_notifications_created ON notifications(created_at DESC);
CREATE TABLE IF NOT EXISTS notification_preferences (
  principal_id TEXT NOT NULL,
  category     TEXT NOT NULL CHECK (category IN ('security','billing_failure','data_deletion','quota','run_checkpoint','run_complete','engagement','product_change','marketing')),
  enabled      BOOLEAN NOT NULL DEFAULT true,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (principal_id, category)
);
CREATE INDEX IF NOT EXISTS idx_prefs_principal ON notification_preferences(principal_id);
CREATE TABLE IF NOT EXISTS webhook_subscriptions (
  subscription_id TEXT PRIMARY KEY,
  tenant_id       TEXT NOT NULL,
  url             TEXT NOT NULL CHECK (char_length(url) BETWEEN 10 AND 2048),
  event_types     TEXT[] NOT NULL DEFAULT '{}',
  secret          TEXT NOT NULL,
  secret_prev     TEXT,
  secret_rotated_at TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_subs_tenant ON webhook_subscriptions(tenant_id);
CREATE INDEX IF NOT EXISTS idx_subs_url ON webhook_subscriptions(tenant_id, url);
CREATE TABLE IF NOT EXISTS webhook_deliveries (
  delivery_id     TEXT PRIMARY KEY,
  subscription_id TEXT NOT NULL REFERENCES webhook_subscriptions(subscription_id) ON DELETE CASCADE,
  tenant_id       TEXT NOT NULL,
  event_type      TEXT NOT NULL,
  payload_json    JSONB NOT NULL,
  signature       TEXT NOT NULL,
  timestamp       TIMESTAMPTZ NOT NULL,
  state           TEXT NOT NULL CHECK (state IN ('pending','delivered','dead_lettered')) DEFAULT 'pending',
  attempts_json   JSONB NOT NULL DEFAULT '[]'::jsonb,
  redeliveries    TEXT[] NOT NULL DEFAULT '{}',
  sequence_no     BIGINT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_deliv_sub_seq ON webhook_deliveries(subscription_id, sequence_no);
CREATE INDEX IF NOT EXISTS idx_deliv_tenant ON webhook_deliveries(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_deliv_state ON webhook_deliveries(state);
CREATE INDEX IF NOT EXISTS idx_deliv_event ON webhook_deliveries(event_type);
CREATE TABLE IF NOT EXISTS push_subscriptions (
  subscription_id TEXT PRIMARY KEY,
  tenant_id       TEXT NOT NULL,
  device_id       TEXT NOT NULL,
  endpoint        TEXT NOT NULL CHECK (char_length(endpoint) BETWEEN 10 AND 2048),
  p256dh_b64      TEXT NOT NULL,
  auth_b64        TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL,
  UNIQUE (tenant_id, device_id)
);
CREATE INDEX IF NOT EXISTS idx_push_tenant ON push_subscriptions(tenant_id, created_at);
CREATE TABLE IF NOT EXISTS inapp_notices (
  notice_id  TEXT PRIMARY KEY,
  tenant_id  TEXT NOT NULL,
  category   TEXT NOT NULL CHECK (category IN ('task_reminder','conflict_digest','quota','billing','security')),
  title      TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  body       TEXT NOT NULL CHECK (char_length(body) <= 500),
  link_url   TEXT,
  created_at TIMESTAMPTZ NOT NULL,
  read_at    TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_inapp_tenant ON inapp_notices(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inapp_created ON inapp_notices(created_at);
CREATE TABLE IF NOT EXISTS android_push_tokens (
  token_id   TEXT PRIMARY KEY,
  tenant_id  TEXT NOT NULL,
  device_id  TEXT NOT NULL,
  token      TEXT NOT NULL CHECK (char_length(token) BETWEEN 20 AND 4096),
  created_at TIMESTAMPTZ NOT NULL,
  UNIQUE (tenant_id, device_id)
);
CREATE INDEX IF NOT EXISTS idx_android_push_tenant ON android_push_tokens(tenant_id, created_at);
