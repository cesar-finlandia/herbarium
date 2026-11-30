// Server data layer of herbarium on the real dev Postgres (DP-UI-DASHBOARD pre-step 2).
//
// The tables are created and removed per test; the rows are tenant-scoped to this file's
// tenant. Needs the dev stack (postgres 5432, minio 9000) and DATABASE_URL in the env.
// Run from the repository root with the dev-stack env, e.g.
// DATABASE_URL=... OBJECT_STORE_ENDPOINT=... ... npx vitest run apps/herbarium/src/server/data-layer.test.ts
//
// The ops run through `createServerHost` with the `workspace` caller — the same caller
// the device uses for `manage_circle`/`collaborate_circle` — and through the HTTP route
// with the `x-fp-caller` header the browser host sets (C-006 §2).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createPool } from "@fp/data";
import { contract as circleContract } from "../../../../products/herbarium/modules/circle/contract/index.js";
import { contract as workspaceContract } from "../../../../products/herbarium/modules/workspace/contract/index.js";
import { handleModulesRequest } from "./modules-handler.js";
import type { ModulesRouteDeps } from "./modules-handler.js";
import { createServerHost } from "./server-host.js";
import { HERBARIUM_SERVER_ENTITIES, createServerData, readServerDataEnv } from "./data-layer.js";
import type { ServerData } from "./data-layer.js";

const TENANT = "hb-data-layer-test";
const DAY_LOG = "day-log-1";

const TABLES = ["invitation", "circle_member", "shared_record", "joined_circle", "validation", "comment", "suggestion", "specimen", "sync_item", "trace_event", "agent_run", "cost_ledger", "cap_counter", "setting", "cap_policy", "retention_policy", "operator_flag"];

const DDL: Record<string, string> = {
  invitation: `CREATE TABLE "invitation" ("id" UUID PRIMARY KEY DEFAULT gen_random_uuid(), "tenant_id" TEXT NOT NULL, "day_log_id" TEXT, "email" TEXT, "status" TEXT, "invited_by" TEXT, "created_at" TEXT, "op_id" TEXT)`,
  circle_member: `CREATE TABLE "circle_member" ("id" UUID PRIMARY KEY DEFAULT gen_random_uuid(), "tenant_id" TEXT NOT NULL, "day_log_id" TEXT, "principal_id" TEXT, "display_name" TEXT, "email" TEXT, "role" TEXT, "since" TEXT, "op_id" TEXT)`,
  shared_record: `CREATE TABLE "shared_record" ("id" UUID PRIMARY KEY DEFAULT gen_random_uuid(), "tenant_id" TEXT NOT NULL, "day_log_key" TEXT, "day_log_name" TEXT, "place_name" TEXT, "day" TEXT, "record_key" TEXT, "revision" INTEGER, "name" TEXT, "rank" TEXT, "state" TEXT, "lane" TEXT, "sensitive" BOOLEAN, "traits_json" TEXT, "photos_json" TEXT, "licence" TEXT, "owner_name" TEXT, "op_id" TEXT)`,
  joined_circle: `CREATE TABLE "joined_circle" ("id" UUID PRIMARY KEY DEFAULT gen_random_uuid(), "tenant_id" TEXT NOT NULL, "circle_ref" TEXT, "day_log_key" TEXT, "owner_name" TEXT, "principal_id" TEXT, "op_id" TEXT)`,
  validation: `CREATE TABLE "validation" ("id" UUID PRIMARY KEY DEFAULT gen_random_uuid(), "tenant_id" TEXT NOT NULL, "specimen_id" TEXT, "author_id" TEXT, "author_name" TEXT, "occurred_at" TEXT, "op_id" TEXT)`,
  comment: `CREATE TABLE "comment" ("id" UUID PRIMARY KEY DEFAULT gen_random_uuid(), "tenant_id" TEXT NOT NULL, "specimen_id" TEXT, "text" TEXT, "author_id" TEXT, "author_name" TEXT, "occurred_at" TEXT, "removed" BOOLEAN, "op_id" TEXT)`,
  suggestion: `CREATE TABLE "suggestion" ("id" UUID PRIMARY KEY DEFAULT gen_random_uuid(), "tenant_id" TEXT NOT NULL, "specimen_id" TEXT, "taxon_id" TEXT, "taxon_name" TEXT, "traits_json" TEXT, "author_id" TEXT, "author_name" TEXT, "occurred_at" TEXT, "op_id" TEXT)`,
  specimen: `CREATE TABLE "specimen" ("id" UUID PRIMARY KEY DEFAULT gen_random_uuid(), "tenant_id" TEXT NOT NULL, "day_log_id" TEXT, "created_at" TEXT, "photo_count" INTEGER, "name" TEXT, "rank" TEXT, "lane" TEXT, "state" TEXT, "sensitive" BOOLEAN)`,
  sync_item: `CREATE TABLE "sync_item" ("id" UUID PRIMARY KEY DEFAULT gen_random_uuid(), "tenant_id" TEXT NOT NULL, "specimen_id" TEXT, "revision" INTEGER, "queued_at" TEXT, "sent" BOOLEAN, "sent_at" TEXT, "op_id" TEXT)`,
  trace_event: `CREATE TABLE "trace_event" ("id" UUID PRIMARY KEY DEFAULT gen_random_uuid(), "tenant_id" TEXT NOT NULL, "run_id" TEXT, "seq" INTEGER, "role" TEXT, "lane" TEXT, "model" TEXT, "cost_micros" INTEGER, "tokens_in" INTEGER, "tokens_out" INTEGER, "sensitive" BOOLEAN, "output_text" TEXT, "at" TEXT, "op_id" TEXT)`,
  agent_run: `CREATE TABLE "agent_run" ("id" UUID PRIMARY KEY DEFAULT gen_random_uuid(), "tenant_id" TEXT NOT NULL, "specimen_ids_json" TEXT, "mode" TEXT, "started_at" TEXT, "outcome" TEXT, "finished" BOOLEAN, "calls" INTEGER, "cost_micros" INTEGER, "budget_calls" INTEGER, "first_lane" TEXT, "op_id" TEXT)`,
  cost_ledger: `CREATE TABLE "cost_ledger" ("id" UUID PRIMARY KEY DEFAULT gen_random_uuid(), "tenant_id" TEXT NOT NULL, "day" TEXT, "lane" TEXT, "calls" INTEGER, "cost_micros" INTEGER, "op_id" TEXT)`,
  cap_counter: `CREATE TABLE "cap_counter" ("id" UUID PRIMARY KEY DEFAULT gen_random_uuid(), "tenant_id" TEXT NOT NULL, "day" TEXT, "lane" TEXT, "calls" INTEGER, "op_id" TEXT)`,
  setting: `CREATE TABLE "setting" ("id" UUID PRIMARY KEY DEFAULT gen_random_uuid(), "tenant_id" TEXT NOT NULL, "key" TEXT, "value" TEXT)`,
  cap_policy: `CREATE TABLE "cap_policy" ("id" UUID PRIMARY KEY DEFAULT gen_random_uuid(), "tenant_id" TEXT NOT NULL, "daily_cloud_cap" INTEGER, "rate_limit_per_minute" INTEGER, "op_id" TEXT)`,
  retention_policy: `CREATE TABLE "retention_policy" ("id" UUID PRIMARY KEY DEFAULT gen_random_uuid(), "tenant_id" TEXT NOT NULL, "retention_days" INTEGER, "op_id" TEXT)`,
  operator_flag: `CREATE TABLE "operator_flag" ("id" UUID PRIMARY KEY DEFAULT gen_random_uuid(), "tenant_id" TEXT NOT NULL, "flag" TEXT, "value" BOOLEAN, "op_id" TEXT)`,
};

let composed: ServerData;
const published: { name: string; payload: unknown }[] = [];
const mails: { to: string; subject: string }[] = [];

// The route passes the session's address and role as module config (the circle
// reads them for the invitation check and the owner rule), so the helper takes
// the same config instead of always passing an empty object.
function circleFor(principalId: string, config: Record<string, unknown> = {}) {
  const host = createServerHost({
    base: composed.base(TENANT, principalId, config),
    operator: false,
    onEvent: async (name, payload) => {
      published.push({ name, payload });
    },
  });
  return host.client("workspace", circleContract);
}

describe("herbarium server data layer on real Postgres", () => {
  beforeAll(async () => {
    composed = await createServerData(readServerDataEnv());
  }, 60000);

  beforeEach(async () => {
    // The tables are created and removed per test, so no test sees another test's rows.
    const pool = createPool(readServerDataEnv().databaseUrl);
    try {
      for (const table of TABLES) {
        await pool.unsafe(`DROP TABLE IF EXISTS "${table}"`);
      }
      for (const table of TABLES) {
        await pool.unsafe(DDL[table] as string);
      }
    } finally {
      await pool.end();
    }
    published.length = 0;
    mails.length = 0;
  });

  afterAll(async () => {
    const pool = createPool(readServerDataEnv().databaseUrl);
    try {
      for (const table of TABLES) {
        await pool.unsafe(`DROP TABLE IF EXISTS "${table}"`);
      }
    } finally {
      await pool.end();
    }
  });

  it("an anonymous session is still refused with 401", async () => {
    const routeDeps: ModulesRouteDeps = {
      session: async () => null,
      base: (tenantId, principalId, config) => composed.base(tenantId, principalId, config),
      operatorTenant: "operator-tenant",
      send: async () => ({ status: "ok" }),
    };
    const response = await handleModulesRequest(
      new Request("https://herbarium.test/api/modules/circle/share_scope", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ input: { dayLogId: DAY_LOG } }),
      }),
      { module: "circle", operation: "share_scope" },
      routeDeps,
    );
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ status: "error", error: { code: "auth.signed_out" } });
  });

  it("invite_member then share_scope answer on real Postgres", async () => {
    const invited = await circleFor("hb-owner").invite_member({
      opId: "op-test-1",
      dayLogId: DAY_LOG,
      email: "friend@example.com",
    });
    expect(invited.status).toBe("ok");
    if (invited.status !== "ok") return;
    expect(typeof invited.value.invitationId).toBe("string");
    expect(published.map((entry) => entry.name)).toEqual(["circle.invitation_created"]);

    const scope = await circleFor("hb-owner").share_scope({ dayLogId: DAY_LOG });
    expect(scope.status).toBe("ok");
    if (scope.status !== "ok") return;
    expect(scope.value.members.length).toBe(1);
  });

  it("accept_invitation adds the second member", async () => {
    const invited = await circleFor("hb-owner").invite_member({
      opId: "op-test-2",
      dayLogId: DAY_LOG,
      email: "friend@example.com",
    });
    if (invited.status !== "ok") expect.fail("invite failed");
    const accepted = await circleFor("hb-friend", { principal_email: "friend@example.com" }).accept_invitation({
      opId: "op-test-3",
      invitationId: invited.value.invitationId,
    });
    expect(accepted.status).toBe("ok");

    const scope = await circleFor("hb-owner").share_scope({ dayLogId: DAY_LOG });
    expect(scope.status).toBe("ok");
    if (scope.status !== "ok") return;
    expect(scope.value.members.length).toBe(2);
  });

  it("post_comment and suggest_species write and read back on real Postgres", async () => {
    // C-006 §1, fixed by the circle lane: the event time is stored in `occurred_at`
    // while contract outputs keep the field name `at`.
    const invited = await circleFor("hb-owner").invite_member({
      opId: "op-test-4a",
      dayLogId: DAY_LOG,
      email: "friend@example.com",
    });
    expect(invited.status).toBe("ok");
    // The route passes the caller's role as module config; the owner may act on
    // any specimen of the account, so the comment and the timeline run as owner.
    const owner = circleFor("hb-owner", { principal_role: "owner", principal_email: "hb-owner@example.test" });
    const posted = await owner.post_comment({
      opId: "op-test-4",
      specimenId: "specimen-1",
      text: "Nice find",
    });
    expect(posted.status).toBe("ok");
    const timeline = await owner.activity_timeline({ specimenId: "specimen-1" });
    expect(timeline.status).toBe("ok");
    if (timeline.status !== "ok") return;
    expect(timeline.value.items).toEqual([
      expect.objectContaining({ what: expect.objectContaining({ text: "Nice find" }) }),
    ]);
  });

  it("server provisioning creates the sync_item queue table (E2E-43 F-43-11)", async () => {
    // The route answered 500 because `sync_records` threw: the server had no
    // `sync_item` table, so `records.sync_with_store` failed its first select.
    // Drop the table and re-run provisioning exactly as the server boots; the op
    // the route calls must answer instead of throwing.
    const pool = createPool(readServerDataEnv().databaseUrl);
    try {
      await pool.unsafe(`DROP TABLE IF EXISTS "sync_item"`);
    } finally {
      await pool.end();
    }
    await createServerData(readServerDataEnv());
    const host = createServerHost({
      base: composed.base(TENANT, "hb-owner", {}),
      operator: false,
      onEvent: async () => {},
    });
    const synced = await host.client("web", workspaceContract).sync_records({ opId: "op-f-43-11", limit: 5 });
    expect(synced.status).toBe("ok");
    if (synced.status !== "ok") return;
    expect(synced.value.sent).toBe(0);
    expect(synced.value.pending).toBe(0);
  });

  it("server provisioning creates the runs tables (E2E-43 F-43-21)", async () => {
    // The route answered 500 because `compare_lanes` threw: the server had no
    // runs tables, so `runs.lane_compare` failed its first select on `trace_event`.
    // Drop the tables and re-run provisioning exactly as the server boots; the op
    // the route calls must answer instead of throwing.
    const pool = createPool(readServerDataEnv().databaseUrl);
    try {
      await pool.unsafe(`DROP TABLE IF EXISTS "trace_event"`);
      await pool.unsafe(`DROP TABLE IF EXISTS "agent_run"`);
      await pool.unsafe(`DROP TABLE IF EXISTS "cost_ledger"`);
      await pool.unsafe(`DROP TABLE IF EXISTS "cap_counter"`);
    } finally {
      await pool.end();
    }
    await createServerData(readServerDataEnv());
    const host = createServerHost({
      base: composed.base(TENANT, "hb-owner", {}),
      operator: false,
      onEvent: async () => {},
    });
    const lanes = await host.client("web", workspaceContract).compare_lanes({});
    expect(lanes.status).toBe("ok");
    if (lanes.status !== "ok") return;
    expect(lanes.value.cloudCalls).toBe(0);
  });

  it("server provisioning creates the settings tables (E2E-43 F-43-25)", async () => {
    // The route answered 500 because `operate_platform` threw: the server had no
    // settings tables, so `settings.spend_summary` failed its first select on
    // `setting`. Drop the tables and re-run provisioning exactly as the server
    // boots; the op the operator console probes must answer instead of throwing.
    const pool = createPool(readServerDataEnv().databaseUrl);
    try {
      await pool.unsafe(`DROP TABLE IF EXISTS "setting"`);
      await pool.unsafe(`DROP TABLE IF EXISTS "cap_policy"`);
      await pool.unsafe(`DROP TABLE IF EXISTS "retention_policy"`);
      await pool.unsafe(`DROP TABLE IF EXISTS "operator_flag"`);
    } finally {
      await pool.end();
    }
    await createServerData(readServerDataEnv());
    const host = createServerHost({
      base: composed.base(TENANT, "hb-owner", {}),
      operator: false,
      onEvent: async () => {},
    });
    const console = await host.client("web", workspaceContract).operate_platform({ opId: "op-f-43-25" });
    expect(console.status).toBe("ok");
    if (console.status !== "ok") return;
    expect(console.value.paused).toBe(false);
  });

  it("the specimen table takes the sync columns", async () => {
    // A `specimen` table from before this change (the DDL above has no sync
    // columns) gains the §5 columns when provisioning re-runs, instead of
    // failing the first record write that carries them.
    const syncColumns = [
      "sync_key",
      "cell",
      "credits",
      "taxon_id",
      "family",
      "reject_note",
      "tie_lane",
      "op_id",
      "last_save_op",
      "revision",
      "cloud_allowed",
      "tie_resolved",
    ];
    const pool = createPool(readServerDataEnv().databaseUrl);
    try {
      const before = (await pool.unsafe(
        `SELECT column_name FROM information_schema.columns WHERE table_name = 'specimen'`,
      )) as { column_name: string }[];
      expect(before.map((row) => row.column_name)).not.toContain("sync_key");
      await createServerData(readServerDataEnv());
      const after = (await pool.unsafe(
        `SELECT column_name FROM information_schema.columns WHERE table_name = 'specimen'`,
      )) as { column_name: string }[];
      const names = after.map((row) => row.column_name);
      for (const column of syncColumns) {
        expect(names).toContain(column);
      }
    } finally {
      await pool.end();
    }
  });

  it("route: operate_platform answers 200 for the operator tenant owner and 403 otherwise (E2E-43 F-43-25)", async () => {
    // The operator console probes this route with the signed-in platform session:
    // an owner of the operator tenant reads the console, anyone else gets the
    // honest denied state. No caller spoofing: the caller is `web`, an edge the
    // locked topology already has.
    const routeFor = (memberships: { tenantId: string; role: string }[]): ModulesRouteDeps => ({
      session: async () => ({
        principalId: "hb-owner",
        tenantId: TENANT,
        memberships,
        requested: null,
        email: "hb-owner@example.test",
        displayName: "Owner",
      }),
      base: (tenantId, principalId, config) => composed.base(tenantId, principalId, config),
      operatorTenant: TENANT,
      send: async () => ({ status: "ok" }),
    });
    const probe = (deps: ModulesRouteDeps) =>
      handleModulesRequest(
        new Request("https://herbarium.test/api/modules/workspace/operate_platform", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            cookie: "fpl_sid=hb-owner",
            "x-fp-caller": "web",
          },
          body: JSON.stringify({ input: { opId: "op-f-43-25-route" } }),
        }),
        { module: "workspace", operation: "operate_platform" },
        deps,
      );
    const allowed = await probe(routeFor([{ tenantId: TENANT, role: "owner" }]));
    expect(allowed.status).toBe(200);
    const denied = await probe(routeFor([{ tenantId: TENANT, role: "member" }]));
    expect(denied.status).toBe(403);
  });

  it("route: invite_member answers ok for the workspace caller (C-006 §2)", async () => {
    const routeDeps: ModulesRouteDeps = {
      session: async () => ({
        principalId: "hb-owner",
        tenantId: TENANT,
        memberships: [{ tenantId: TENANT, role: "owner" }],
        requested: null,
        email: "hb-owner@example.test",
        displayName: "Owner",
      }),
      base: (tenantId, principalId, config) => composed.base(tenantId, principalId, config),
      operatorTenant: "operator-tenant",
      // Inviting needs an owner (invite_member is outside the nine member
      // operations); the C-006 caller edge is what this test proves.
      send: async (to, subject) => {
        mails.push({ to, subject });
        return { status: "ok" };
      },
    };
    const response = await handleModulesRequest(
      new Request("https://herbarium.test/api/modules/circle/invite_member", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: "fpl_sid=hb-owner",
          "x-fp-caller": "workspace",
        },
        body: JSON.stringify({
          input: { opId: "op-test-5", dayLogId: DAY_LOG, email: "route@example.com" },
        }),
      }),
      { module: "circle", operation: "invite_member" },
      routeDeps,
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { value: { invitationId: string } };
    expect(typeof body.value.invitationId).toBe("string");
    // No platform membership is created: only the invitation mail goes out.
    expect(mails).toEqual([{ to: "route@example.com", subject: "You are invited to an outing" }]);
  });

  it("route: the web caller still gets 403 and an unknown caller 400 (C-006 §2)", async () => {
    const routeDeps: ModulesRouteDeps = {
      session: async () => ({
        principalId: "hb-owner",
        tenantId: TENANT,
        memberships: [{ tenantId: TENANT, role: "owner" }],
        requested: null,
        email: "hb-owner@example.test",
        displayName: "Owner",
      }),
      base: (tenantId, principalId, config) => composed.base(tenantId, principalId, config),
      operatorTenant: "operator-tenant",
      // The member gate answers first with module.forbidden, so the
      // caller-edge assertions run as the owner to reach the edge check.
      send: async () => ({ status: "ok" }),
    };
    const webCall = await handleModulesRequest(
      new Request("https://herbarium.test/api/modules/circle/invite_member", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: "fpl_sid=hb-owner",
          "x-fp-caller": "web",
        },
        body: JSON.stringify({
          input: { opId: "op-test-6", dayLogId: DAY_LOG, email: "web@example.com" },
        }),
      }),
      { module: "circle", operation: "invite_member" },
      routeDeps,
    );
    expect(webCall.status).toBe(403);
    expect(((await webCall.json()) as { error: { code: string } }).error.code).toBe(
      "module.undeclared_edge",
    );
    const unknownCall = await handleModulesRequest(
      new Request("https://herbarium.test/api/modules/circle/invite_member", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: "fpl_sid=hb-owner",
          "x-fp-caller": "nope",
        },
        body: JSON.stringify({
          input: { opId: "op-test-7", dayLogId: DAY_LOG, email: "x@example.com" },
        }),
      }),
      { module: "circle", operation: "invite_member" },
      routeDeps,
    );
    expect(unknownCall.status).toBe(400);
  });

  it("the shared tables declare every column the circle writes", async () => {
    const columns = Object.fromEntries(
      HERBARIUM_SERVER_ENTITIES.map((entity) => [entity.name, entity.columns.map((column) => column.name)]),
    );
    expect(columns["shared_record"]).toEqual([
      "id",
      "tenant_id",
      "day_log_key",
      "day_log_name",
      "place_name",
      "day",
      "record_key",
      "revision",
      "name",
      "rank",
      "state",
      "lane",
      "sensitive",
      "traits_json",
      "photos_json",
      "licence",
      "owner_name",
      "op_id",
    ]);
    expect(columns["joined_circle"]).toEqual([
      "id",
      "tenant_id",
      "circle_ref",
      "day_log_key",
      "owner_name",
      "principal_id",
      "op_id",
    ]);
    expect(columns["circle_member"]).toContain("email");
  });

  it("the tenant files port can remove an artifact", async () => {
    const files = composed.base(TENANT, "hb-owner", {}).files;
    expect(typeof files.remove).toBe("function");
    // The files port checks magic bytes against the declared type: a JPEG starts with FF D8 FF.
    const put = await files.put("shared/probe/0.jpg", new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]), {
      contentType: "image/jpeg",
      retentionClass: "until_deletion",
    });
    expect(put.status).toBe("ok");
    if (put.status !== "ok") return;
    const removed = await files.remove?.(put.value.artifactId);
    expect(removed?.status).toBe("ok");
  });
});
