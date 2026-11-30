-- @fp/notify whatsapp/inbound.sql — the exactly-once table for inbound WhatsApp messages.
--
-- Meta delivers at-least-once and retries a non-200 for up to seven days, so the same
-- `messages[].id` arrives more than once as a matter of routine, not as an error. Without this
-- table a retried delivery would run the receptionist twice and send the patient two replies.
--
-- The primary key is the provider's own message id, so the insert IS the deduplication: one
-- statement, no read-then-write race, correct under concurrency across every API instance.

CREATE TABLE IF NOT EXISTS whatsapp_inbound_seen (
  provider_message_id text PRIMARY KEY,
  tenant_id           text NOT NULL,
  phone_number_id     text NOT NULL,
  from_e164           text NOT NULL,
  received_at         timestamptz NOT NULL DEFAULT now(),
  processed_at        timestamptz,
  outcome             text
);

CREATE INDEX IF NOT EXISTS whatsapp_inbound_seen_tenant_received
  ON whatsapp_inbound_seen (tenant_id, received_at DESC);

-- Rows older than 30 days carry no information: Meta's retry window is seven days.
-- The sweep is run by the operator console's retention job, not by this table.
