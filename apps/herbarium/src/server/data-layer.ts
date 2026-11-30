// apps/herbarium/src/server/data-layer.ts — the server data layer (DP-UI-DASHBOARD pre-step 2).
//
// The platform Postgres through `@fp/data`, composed like `another app of the platform`:
// `createDataLayer` with the platform env, the herbarium server entities registered, the
// tables created at boot, `{ db, files }` from `data.forTenant` for the server base context,
// an honest server `ai` (no server model exists; no remote module calls it) and the
// platform mail for the circle invitation event. No platform membership is created:
// the mail carries the join link to the inviting account's circle.
//
// Served entities are exactly what the server route can reach: the circle module's tables
// plus the specimen rows `share_scope` and `activity_timeline` read through records.
// (C-006 §1, fixed by the circle lane: the event time is stored in `occurred_at`, and
// contract outputs keep the field name `at`.)
import { createDataLayer } from "@fp/data";
import type { DataLayer } from "@fp/data";
import type { EntityDeclaration } from "@fp/contract";
import type { AiPort, DbPort, FilesPort, ProductContext } from "@fp/contract";
import { createIdentity, createMemoryIdentityStore, makeLocalIdentityProvider } from "@fp/identity";
import { err, makeError, systemClock, ulidGenerator } from "@fp/kernel";
import type { PrincipalId, ProductId, TenantId } from "@fp/kernel";
import { createFileSinkEmailProvider, emailProviderFromEnv } from "@fp/notify";
import type { EmailProvider } from "@fp/notify";
import { createBaseContext } from "../host/base-context.js";

const SERVER_PRODUCT_ID = "herbarium" as ProductId;

function text(name: string, sensitiveClass?: "pii_name" | "pii_email" | "customer_content") {
  return sensitiveClass === undefined
    ? { name, type: "text" as const, nullable: true }
    : { name, type: "text" as const, nullable: true, sensitiveClass };
}

function uuidId() {
  return { name: "id", type: "uuid" as const, nullable: false };
}

function tenant() {
  return { name: "tenant_id", type: "text" as const, nullable: false };
}

// The circle invitation rows (`op-invite-member`, `op-accept-invitation`): every column
// the ops read or write.
const INVITATION: EntityDeclaration = {
  name: "invitation",
  owningProductId: SERVER_PRODUCT_ID,
  ownerModule: "circle",
  columns: [
    uuidId(),
    tenant(),
    text("day_log_id"),
    text("email", "pii_email"),
    text("status"),
    text("invited_by"),
    text("created_at"),
    text("op_id"),
  ],
  tenantColumn: "tenant_id",
  retentionClass: "until_deletion",
  inExport: true,
  inDeletion: true,
  migrationFiles: [],
};

const CIRCLE_MEMBER: EntityDeclaration = {
  name: "circle_member",
  owningProductId: SERVER_PRODUCT_ID,
  ownerModule: "circle",
  columns: [
    uuidId(),
    tenant(),
    text("day_log_id"),
    text("principal_id"),
    text("display_name", "pii_name"),
    text("email", "pii_email"),
    text("role"),
    text("since"),
    text("op_id"),
  ],
  tenantColumn: "tenant_id",
  retentionClass: "until_deletion",
  inExport: true,
  inDeletion: true,
  migrationFiles: [],
};

const VALIDATION: EntityDeclaration = {
  name: "validation",
  owningProductId: SERVER_PRODUCT_ID,
  ownerModule: "circle",
  columns: [uuidId(), tenant(), text("specimen_id"), text("author_id"), text("author_name", "pii_name"), text("occurred_at"), text("op_id")],
  tenantColumn: "tenant_id",
  retentionClass: "until_deletion",
  inExport: true,
  inDeletion: true,
  migrationFiles: [],
};

const COMMENT: EntityDeclaration = {
  name: "comment",
  owningProductId: SERVER_PRODUCT_ID,
  ownerModule: "circle",
  columns: [
    uuidId(),
    tenant(),
    text("specimen_id"),
    text("text", "customer_content"),
    text("author_id"),
    text("author_name", "pii_name"),
    text("occurred_at"),
    { name: "removed", type: "boolean" as const, nullable: true },
    text("op_id"),
  ],
  tenantColumn: "tenant_id",
  retentionClass: "until_deletion",
  inExport: true,
  inDeletion: true,
  migrationFiles: [],
};

const SUGGESTION: EntityDeclaration = {
  name: "suggestion",
  owningProductId: SERVER_PRODUCT_ID,
  ownerModule: "circle",
  columns: [
    uuidId(),
    tenant(),
    text("specimen_id"),
    text("taxon_id"),
    // E2E-43 F-43-68: `circle.suggest_species` stores the chosen name so the
    // activity line and replays read `Suggested <name>`; the column was
    // missing from the server table and the insert threw on real SQL.
    text("taxon_name"),
    text("traits_json"),
    text("author_id"),
    text("author_name", "pii_name"),
    text("occurred_at"),
    text("op_id"),
  ],
  tenantColumn: "tenant_id",
  retentionClass: "until_deletion",
  inExport: true,
  inDeletion: true,
  migrationFiles: [],
};

// The specimen rows `share_scope` and `activity_timeline` read through
// records `list_records`: exactly the columns `specimenHead` reads.
const SPECIMEN: EntityDeclaration = {
  name: "specimen",
  owningProductId: SERVER_PRODUCT_ID,
  ownerModule: "records",
  columns: [
    uuidId(),
    tenant(),
    text("day_log_id"),
    text("created_at"),
    { name: "photo_count", type: "integer" as const, nullable: true },
    text("name"),
    text("rank"),
    text("lane"),
    text("state"),
    { name: "sensitive", type: "boolean" as const, nullable: true },
    // DP-CLOUD-SYNC §5 Server columns.
    { name: "sync_key", type: "text" as const, nullable: true },
    { name: "cell", type: "text" as const, nullable: true },
    { name: "credits", type: "text" as const, nullable: true },
    { name: "taxon_id", type: "text" as const, nullable: true },
    { name: "family", type: "text" as const, nullable: true },
    { name: "reject_note", type: "text" as const, nullable: true },
    { name: "tie_lane", type: "text" as const, nullable: true },
    { name: "op_id", type: "text" as const, nullable: true },
    { name: "last_save_op", type: "text" as const, nullable: true },
    { name: "revision", type: "integer" as const, nullable: true },
    { name: "cloud_allowed", type: "boolean" as const, nullable: true },
    { name: "tie_resolved", type: "boolean" as const, nullable: true },
  ],
  tenantColumn: "tenant_id",
  retentionClass: "until_deletion",
  inExport: true,
  inDeletion: true,
  migrationFiles: [],
};

// The offline queue rows `sync_records` reads through records `sync_with_store`
// (E2E-43 F-43-11): exactly the columns `queue_pending_sync` writes and
// `sync_with_store` reads. Without this entity the server has no `sync_item`
// table, the select fails, the op throws, and the route answers 500.
const SYNC_ITEM: EntityDeclaration = {
  name: "sync_item",
  owningProductId: SERVER_PRODUCT_ID,
  ownerModule: "records",
  columns: [
    uuidId(),
    tenant(),
    text("specimen_id"),
    { name: "revision", type: "integer" as const, nullable: true },
    text("queued_at"),
    { name: "sent", type: "boolean" as const, nullable: true },
    text("sent_at"),
    text("op_id"),
  ],
  tenantColumn: "tenant_id",
  retentionClass: "until_deletion",
  inExport: true,
  inDeletion: true,
  migrationFiles: [],
};

// `runs.lane_compare` reads. Without these entities the server has no runs
// tables, the first select fails, the op throws, and the route answers 500
// (E2E-43 F-43-21: `workspace.compare_lanes` for the sensitive-record check).
// Every column the runs ops read or write (`op-lane-compare`, `op-start-run`,
// `op-finish-run`, `op-record-call-steps`, `op-list-runs`, `head.runHead`) —
// except the physical `at` column of `trace_event`: the data registry rejects
// one- and two-letter column names, so it cannot be declared. The DDL below
// still creates it (device-written rows carry it), `SELECT *` returns it, and
// `lane_compare` reads it; only a server-side insert carrying `at` would be
// refused by validation, and no app flow writes trace rows server-side
// (the runs module is device-local in the browser composition).
const TRACE_EVENT: EntityDeclaration = {
  name: "trace_event",
  owningProductId: SERVER_PRODUCT_ID,
  ownerModule: "runs",
  columns: [
    uuidId(),
    tenant(),
    text("run_id"),
    { name: "seq", type: "integer" as const, nullable: true },
    text("role"),
    text("lane"),
    text("model"),
    { name: "cost_micros", type: "integer" as const, nullable: true },
    { name: "tokens_in", type: "integer" as const, nullable: true },
    { name: "tokens_out", type: "integer" as const, nullable: true },
    { name: "sensitive", type: "boolean" as const, nullable: true },
    text("output_text"),
    text("op_id"),
  ],
  tenantColumn: "tenant_id",
  retentionClass: "until_deletion",
  inExport: true,
  inDeletion: true,
  migrationFiles: [],
};

const AGENT_RUN: EntityDeclaration = {
  name: "agent_run",
  owningProductId: SERVER_PRODUCT_ID,
  ownerModule: "runs",
  columns: [
    uuidId(),
    tenant(),
    text("specimen_ids_json"),
    text("mode"),
    text("started_at"),
    text("outcome"),
    { name: "finished", type: "boolean" as const, nullable: true },
    { name: "calls", type: "integer" as const, nullable: true },
    { name: "cost_micros", type: "integer" as const, nullable: true },
    { name: "budget_calls", type: "integer" as const, nullable: true },
    text("first_lane"),
    text("op_id"),
  ],
  tenantColumn: "tenant_id",
  retentionClass: "until_deletion",
  inExport: true,
  inDeletion: true,
  migrationFiles: [],
};

const COST_LEDGER: EntityDeclaration = {
  name: "cost_ledger",
  owningProductId: SERVER_PRODUCT_ID,
  ownerModule: "runs",
  columns: [
    uuidId(),
    tenant(),
    text("day"),
    text("lane"),
    { name: "calls", type: "integer" as const, nullable: true },
    { name: "cost_micros", type: "integer" as const, nullable: true },
    text("op_id"),
  ],
  tenantColumn: "tenant_id",
  retentionClass: "until_deletion",
  inExport: true,
  inDeletion: true,
  migrationFiles: [],
};

const CAP_COUNTER: EntityDeclaration = {
  name: "cap_counter",
  owningProductId: SERVER_PRODUCT_ID,
  ownerModule: "runs",
  columns: [
    uuidId(),
    tenant(),
    text("day"),
    text("lane"),
    { name: "calls", type: "integer" as const, nullable: true },
    text("op_id"),
  ],
  tenantColumn: "tenant_id",
  retentionClass: "until_deletion",
  inExport: true,
  inDeletion: true,
  migrationFiles: [],
};

// `settings.spend_summary` / `settings.operator_flags` read, and
// `settings.set_operator_flag` writes. Without these entities the server has no
// settings tables, the first select fails, the op throws, and the route answers
// 500 (E2E-43 F-43-25: `workspace.operate_platform` for the operator console):
// exactly the columns `settings-store.readView` (`setting`, `cap_policy`,
// `retention_policy`), `operatorFlags` and `setOperatorFlag` (`operator_flag`)
// read or write.
const SETTING: EntityDeclaration = {
  name: "setting",
  owningProductId: SERVER_PRODUCT_ID,
  ownerModule: "settings",
  columns: [uuidId(), tenant(), text("key"), text("value")],
  tenantColumn: "tenant_id",
  retentionClass: "until_deletion",
  inExport: true,
  inDeletion: true,
  migrationFiles: [],
};

const CAP_POLICY: EntityDeclaration = {
  name: "cap_policy",
  owningProductId: SERVER_PRODUCT_ID,
  ownerModule: "settings",
  columns: [
    uuidId(),
    tenant(),
    { name: "daily_cloud_cap", type: "integer" as const, nullable: true },
    { name: "rate_limit_per_minute", type: "integer" as const, nullable: true },
    text("op_id"),
  ],
  tenantColumn: "tenant_id",
  retentionClass: "until_deletion",
  inExport: true,
  inDeletion: true,
  migrationFiles: [],
};

const RETENTION_POLICY: EntityDeclaration = {
  name: "retention_policy",
  owningProductId: SERVER_PRODUCT_ID,
  ownerModule: "settings",
  columns: [
    uuidId(),
    tenant(),
    { name: "retention_days", type: "integer" as const, nullable: true },
    text("op_id"),
  ],
  tenantColumn: "tenant_id",
  retentionClass: "until_deletion",
  inExport: true,
  inDeletion: true,
  migrationFiles: [],
};

const OPERATOR_FLAG: EntityDeclaration = {
  name: "operator_flag",
  owningProductId: SERVER_PRODUCT_ID,
  ownerModule: "settings",
  columns: [
    uuidId(),
    tenant(),
    text("flag"),
    { name: "value", type: "boolean" as const, nullable: true },
    text("op_id"),
  ],
  tenantColumn: "tenant_id",
  retentionClass: "until_deletion",
  inExport: true,
  inDeletion: true,
  migrationFiles: [],
};

// The shared copies of the circle (`op-publish-record`, `op-read-shared`,
// `op-list-shared`): every column the circle writes. No coordinates travel here.
const SHARED_RECORD: EntityDeclaration = {
  name: "shared_record",
  owningProductId: SERVER_PRODUCT_ID,
  ownerModule: "circle",
  columns: [
    uuidId(),
    tenant(),
    text("day_log_key"),
    text("day_log_name", "customer_content"),
    text("place_name", "customer_content"),
    text("day"),
    text("record_key"),
    { name: "revision", type: "integer" as const, nullable: true },
    text("name"),
    text("rank"),
    text("state"),
    text("lane"),
    { name: "sensitive", type: "boolean" as const, nullable: true },
    text("traits_json", "customer_content"),
    text("photos_json", "customer_content"),
    text("licence"),
    text("owner_name", "pii_name"),
    text("op_id"),
  ],
  tenantColumn: "tenant_id",
  retentionClass: "until_deletion",
  inExport: true,
  inDeletion: true,
  migrationFiles: [],
};

// The circles the caller joined on other accounts (`op-joined-circles`).
const JOINED_CIRCLE: EntityDeclaration = {
  name: "joined_circle",
  owningProductId: SERVER_PRODUCT_ID,
  ownerModule: "circle",
  columns: [
    uuidId(),
    tenant(),
    text("circle_ref"),
    text("day_log_key"),
    text("owner_name", "pii_name"),
    text("principal_id"),
    text("op_id"),
  ],
  tenantColumn: "tenant_id",
  retentionClass: "until_deletion",
  inExport: true,
  inDeletion: true,
  migrationFiles: [],
};

export const HERBARIUM_SERVER_ENTITIES: EntityDeclaration[] = [
  INVITATION,
  CIRCLE_MEMBER,
  SHARED_RECORD,
  JOINED_CIRCLE,
  VALIDATION,
  COMMENT,
  SUGGESTION,
  SPECIMEN,
  SYNC_ITEM,
  TRACE_EVENT,
  AGENT_RUN,
  COST_LEDGER,
  CAP_COUNTER,
  SETTING,
  CAP_POLICY,
  RETENTION_POLICY,
  OPERATOR_FLAG,
];

const SERVER_DDL = [
  `CREATE TABLE IF NOT EXISTS "invitation" ("id" UUID PRIMARY KEY DEFAULT gen_random_uuid(), "tenant_id" TEXT NOT NULL, "day_log_id" TEXT, "email" TEXT, "status" TEXT, "invited_by" TEXT, "created_at" TEXT, "op_id" TEXT)`,
  `CREATE TABLE IF NOT EXISTS "circle_member" ("id" UUID PRIMARY KEY DEFAULT gen_random_uuid(), "tenant_id" TEXT NOT NULL, "day_log_id" TEXT, "principal_id" TEXT, "display_name" TEXT, "email" TEXT, "role" TEXT, "since" TEXT, "op_id" TEXT)`,
  `CREATE TABLE IF NOT EXISTS "shared_record" ("id" UUID PRIMARY KEY DEFAULT gen_random_uuid(), "tenant_id" TEXT NOT NULL, "day_log_key" TEXT, "day_log_name" TEXT, "place_name" TEXT, "day" TEXT, "record_key" TEXT, "revision" INTEGER, "name" TEXT, "rank" TEXT, "state" TEXT, "lane" TEXT, "sensitive" BOOLEAN, "traits_json" TEXT, "photos_json" TEXT, "licence" TEXT, "owner_name" TEXT, "op_id" TEXT)`,
  `CREATE TABLE IF NOT EXISTS "joined_circle" ("id" UUID PRIMARY KEY DEFAULT gen_random_uuid(), "tenant_id" TEXT NOT NULL, "circle_ref" TEXT, "day_log_key" TEXT, "owner_name" TEXT, "principal_id" TEXT, "op_id" TEXT)`,
  `CREATE TABLE IF NOT EXISTS "validation" ("id" UUID PRIMARY KEY DEFAULT gen_random_uuid(), "tenant_id" TEXT NOT NULL, "specimen_id" TEXT, "author_id" TEXT, "author_name" TEXT, "occurred_at" TEXT, "op_id" TEXT)`,
  `CREATE TABLE IF NOT EXISTS "comment" ("id" UUID PRIMARY KEY DEFAULT gen_random_uuid(), "tenant_id" TEXT NOT NULL, "specimen_id" TEXT, "text" TEXT, "author_id" TEXT, "author_name" TEXT, "occurred_at" TEXT, "removed" BOOLEAN, "op_id" TEXT)`,
  `CREATE TABLE IF NOT EXISTS "suggestion" ("id" UUID PRIMARY KEY DEFAULT gen_random_uuid(), "tenant_id" TEXT NOT NULL, "specimen_id" TEXT, "taxon_id" TEXT, "taxon_name" TEXT, "traits_json" TEXT, "author_id" TEXT, "author_name" TEXT, "occurred_at" TEXT, "op_id" TEXT)`,
  `CREATE TABLE IF NOT EXISTS "specimen" ("id" UUID PRIMARY KEY DEFAULT gen_random_uuid(), "tenant_id" TEXT NOT NULL, "day_log_id" TEXT, "created_at" TEXT, "photo_count" INTEGER, "name" TEXT, "rank" TEXT, "lane" TEXT, "state" TEXT, "sensitive" BOOLEAN)`,
  `CREATE TABLE IF NOT EXISTS "sync_item" ("id" UUID PRIMARY KEY DEFAULT gen_random_uuid(), "tenant_id" TEXT NOT NULL, "specimen_id" TEXT, "revision" INTEGER, "queued_at" TEXT, "sent" BOOLEAN, "sent_at" TEXT, "op_id" TEXT)`,
  `CREATE TABLE IF NOT EXISTS "trace_event" ("id" UUID PRIMARY KEY DEFAULT gen_random_uuid(), "tenant_id" TEXT NOT NULL, "run_id" TEXT, "seq" INTEGER, "role" TEXT, "lane" TEXT, "model" TEXT, "cost_micros" INTEGER, "tokens_in" INTEGER, "tokens_out" INTEGER, "sensitive" BOOLEAN, "output_text" TEXT, "at" TEXT, "op_id" TEXT)`,
  `CREATE TABLE IF NOT EXISTS "agent_run" ("id" UUID PRIMARY KEY DEFAULT gen_random_uuid(), "tenant_id" TEXT NOT NULL, "specimen_ids_json" TEXT, "mode" TEXT, "started_at" TEXT, "outcome" TEXT, "finished" BOOLEAN, "calls" INTEGER, "cost_micros" INTEGER, "budget_calls" INTEGER, "first_lane" TEXT, "op_id" TEXT)`,
  `CREATE TABLE IF NOT EXISTS "cost_ledger" ("id" UUID PRIMARY KEY DEFAULT gen_random_uuid(), "tenant_id" TEXT NOT NULL, "day" TEXT, "lane" TEXT, "calls" INTEGER, "cost_micros" INTEGER, "op_id" TEXT)`,
  `CREATE TABLE IF NOT EXISTS "cap_counter" ("id" UUID PRIMARY KEY DEFAULT gen_random_uuid(), "tenant_id" TEXT NOT NULL, "day" TEXT, "lane" TEXT, "calls" INTEGER, "op_id" TEXT)`,
  `CREATE TABLE IF NOT EXISTS "setting" ("id" UUID PRIMARY KEY DEFAULT gen_random_uuid(), "tenant_id" TEXT NOT NULL, "key" TEXT, "value" TEXT)`,
  `CREATE TABLE IF NOT EXISTS "cap_policy" ("id" UUID PRIMARY KEY DEFAULT gen_random_uuid(), "tenant_id" TEXT NOT NULL, "daily_cloud_cap" INTEGER, "rate_limit_per_minute" INTEGER, "op_id" TEXT)`,
  `CREATE TABLE IF NOT EXISTS "retention_policy" ("id" UUID PRIMARY KEY DEFAULT gen_random_uuid(), "tenant_id" TEXT NOT NULL, "retention_days" INTEGER, "op_id" TEXT)`,
  `CREATE TABLE IF NOT EXISTS "operator_flag" ("id" UUID PRIMARY KEY DEFAULT gen_random_uuid(), "tenant_id" TEXT NOT NULL, "flag" TEXT, "value" BOOLEAN, "op_id" TEXT)`,
];

// DP-CLOUD-SYNC §5 Server columns: an existing `specimen` table gains the
// columns `IF NOT EXISTS`, which keeps provisioning idempotent.
const SERVER_ALTER = [
  `ALTER TABLE "circle_member" ADD COLUMN IF NOT EXISTS "email" TEXT`,
  `ALTER TABLE "suggestion" ADD COLUMN IF NOT EXISTS "taxon_name" TEXT`,
  `ALTER TABLE "specimen" ADD COLUMN IF NOT EXISTS "sync_key" TEXT`,
  `ALTER TABLE "specimen" ADD COLUMN IF NOT EXISTS "cell" TEXT`,
  `ALTER TABLE "specimen" ADD COLUMN IF NOT EXISTS "credits" TEXT`,
  `ALTER TABLE "specimen" ADD COLUMN IF NOT EXISTS "taxon_id" TEXT`,
  `ALTER TABLE "specimen" ADD COLUMN IF NOT EXISTS "family" TEXT`,
  `ALTER TABLE "specimen" ADD COLUMN IF NOT EXISTS "reject_note" TEXT`,
  `ALTER TABLE "specimen" ADD COLUMN IF NOT EXISTS "tie_lane" TEXT`,
  `ALTER TABLE "specimen" ADD COLUMN IF NOT EXISTS "op_id" TEXT`,
  `ALTER TABLE "specimen" ADD COLUMN IF NOT EXISTS "last_save_op" TEXT`,
  `ALTER TABLE "specimen" ADD COLUMN IF NOT EXISTS "revision" INTEGER`,
  `ALTER TABLE "specimen" ADD COLUMN IF NOT EXISTS "cloud_allowed" BOOLEAN`,
  `ALTER TABLE "specimen" ADD COLUMN IF NOT EXISTS "tie_resolved" BOOLEAN`,
];

export interface ServerDataEnv {
  databaseUrl: string;
  objectStoreEndpoint: string;
  objectStoreBucket: string;
  objectStoreRegion: string;
  encryptionKeyRef: string;
  apiOrigin: string;
  operatorTenant: string | undefined;
  mailDir: string;
  mailDelivery: string | undefined;
  smtpHost: string | undefined;
  smtpPort: string | undefined;
}

export function readServerDataEnv(source: Record<string, string | undefined> = process.env): ServerDataEnv {
  const missing: string[] = [];
  const required = (name: string): string => {
    const value = source[name];
    if (value === undefined || value === "") {
      missing.push(name);
      return "";
    }
    return value;
  };
  const env: ServerDataEnv = {
    databaseUrl: required("DATABASE_URL"),
    objectStoreEndpoint: required("OBJECT_STORE_ENDPOINT"),
    objectStoreBucket: required("OBJECT_STORE_BUCKET"),
    objectStoreRegion: source["OBJECT_STORE_REGION"] ?? "us-east-1",
    encryptionKeyRef: required("ENCRYPTION_KEY_REF"),
    apiOrigin: source["FP_API_ORIGIN"] ?? "http://127.0.0.1:4101",
    operatorTenant: source["HERBARIUM_OPERATOR_TENANT"],
    mailDir: source["MAIL_SINK_DIR"] ?? ".local/mail",
    mailDelivery: source["MAIL_DELIVERY"],
    smtpHost: source["MAIL_SMTP_HOST"],
    smtpPort: source["MAIL_SMTP_PORT"],
  };
  if (missing.length > 0) {
    throw new Error(`herbarium.server_config: missing ${missing.join(", ")}`);
  }
  return env;
}

export interface ServerData {
  base: (tenantId: string, principalId: string | null, config: Record<string, unknown>) => ProductContext<unknown>;
  send: (to: string, subject: string, text: string) => Promise<{ status: "ok" | "error" }>;
  operatorTenant: string | undefined;
}

function serverAi(): AiPort {
  const unavailable = () =>
    err(
      makeError({
        class: "upstream_unavailable",
        code: "server.no_model",
        userMessage: "The server has no model configured.",
        operatorDetail: "data-layer: server ai refused; no remote module calls ai",
        retryable: false,
      }),
    );
  return { call: async () => unavailable(), tool: async () => unavailable() };
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export async function createServerData(env: ServerDataEnv): Promise<ServerData> {
  const identity = createIdentity({ sessionTtlSeconds: 86400 }, {
    clock: systemClock,
    ids: ulidGenerator,
    provider: makeLocalIdentityProvider(systemClock, ulidGenerator, createMemoryIdentityStore(systemClock)),
  });
  const dataResult = await createDataLayer(
    {
      databaseUrl: env.databaseUrl,
      objectStore: {
        endpoint: env.objectStoreEndpoint,
        bucket: env.objectStoreBucket,
        region: env.objectStoreRegion,
      },
      encryptionKeyRef: env.encryptionKeyRef,
      signedUrlMaxTtlSeconds: 3600,
      uploadMaxBytes: 10485760,
      allowedUploadMimeTypes: ["image/png", "image/jpeg", "image/webp"],
      // A shared photograph is removed through the tenant files port, which
      // needs the large-upload mixin for `remove`.
      largeUpload: {
        maxBytes: 10485760,
        partBytes: 5242880,
        sessionTtlSeconds: 3600,
        allowedMimeTypes: ["image/jpeg"],
      },
    },
    { clock: systemClock, ids: ulidGenerator, identity },
  );
  if (dataResult.status === "error") throw new Error(dataResult.error.operatorDetail);
  const data: DataLayer = dataResult.value;
  const registered = data.registerEntities(HERBARIUM_SERVER_ENTITIES);
  if (registered.status === "error") throw new Error(registered.error.operatorDetail);
  for (const ddl of SERVER_DDL) {
    const applied = await data.platform.query(ddl, []);
    if (applied.status === "error") throw new Error(applied.error.operatorDetail);
  }
  for (const ddl of SERVER_ALTER) {
    const applied = await data.platform.query(ddl, []);
    if (applied.status === "error") throw new Error(applied.error.operatorDetail);
  }

  const mail: EmailProvider = emailProviderFromEnv(
    systemClock,
    { fileSink: createFileSinkEmailProvider(systemClock, env.mailDir) },
    { MAIL_DELIVERY: env.mailDelivery, MAIL_SMTP_HOST: env.smtpHost, MAIL_SMTP_PORT: env.smtpPort },
  );

  return {
    operatorTenant: env.operatorTenant,
    base: (tenantId: string, principalId: string | null, config: Record<string, unknown>) => {
      const scope = data.forTenant(tenantId as TenantId, SERVER_PRODUCT_ID);
      const db: DbPort = scope.db;
      const files: FilesPort = scope.files;
      return createBaseContext({ tenantId, principalId, db, files, ai: serverAi(), config });
    },
    send: async (to: string, subject: string, text: string) => {
      const sent = await mail.send({ to, subject, text, html: `<p>${escapeHtml(text).replace(/\n/g, "<br>")}</p>` });
      return sent.status === "ok" ? { status: "ok" } : { status: "error" };
    },
  };
}

let cached: ServerData | null = null;

export async function getServerData(): Promise<ServerData> {
  if (cached === null) cached = await createServerData(readServerDataEnv());
  return cached;
}

export function resetServerDataForTests(): void {
  cached = null;
}
