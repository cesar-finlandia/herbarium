import { describe, expect, it } from "vitest";
import { err, makeError } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import { formatConformance, runConformance } from "@fp/contract/testkit";
import { contract } from "../contract/index.js";
import { provider } from "../src/provider.js";

const AT = "2026-11-24T09:00:00.000Z";
const OWNER_MAIL = "user-1@example.com";

async function insert(ctx: ModuleContext, entity: string, row: Record<string, unknown>): Promise<string> {
  const made = await ctx.db.insert(entity, row);
  if (made.status !== "ok") throw new Error(`conformance: insert ${entity} failed`);
  return made.value.id;
}

async function seedId(ctx: ModuleContext, entity: string, row: Record<string, unknown>, id: string): Promise<void> {
  const temp = await insert(ctx, entity, row);
  const done = await ctx.db.update(entity, { id: temp }, { id });
  if (done.status !== "ok") throw new Error(`conformance: rename ${entity} failed`);
}

async function seedMember(ctx: ModuleContext, dayLogId: string, principalId: string, role: string): Promise<void> {
  await insert(ctx, "circle_member", { day_log_id: dayLogId, principal_id: principalId, display_name: "User One", role, since: AT, op_id: `seed-${principalId}` });
}

async function seedShared(ctx: ModuleContext, recordKey: string, dayLogKey: string, opId: string, sensitive = false): Promise<void> {
  await insert(ctx, "shared_record", {
    record_key: recordKey,
    day_log_key: dayLogKey,
    day_log_name: "Walk",
    place_name: "",
    day: AT,
    revision: 1,
    name: "Oak",
    rank: "species",
    state: "confirmed",
    lane: "in_cloud",
    sensitive,
    traits_json: "[]",
    photos_json: "[]",
    licence: "CC-BY",
    owner_name: "Owner",
    op_id: opId,
  });
}

const REJECTED = [
  "circle.accept_invitation#error:rejected",
  "circle.invite_member#error:rejected",
  "circle.post_comment#error:rejected",
  "circle.remove_member#error:rejected",
  "circle.remove_comment#error:rejected",
  "circle.suggest_species#error:rejected",
  "circle.publish_record#error:rejected",
  "circle.withdraw_shared#error:rejected",
  "circle.remember_circle#error:rejected",
];

describe("circle conformance", () => {
  it("the circle provider passes its conformance suite", async () => {
    let suiteCtx: ModuleContext | undefined;
    let suiteFiles: ModuleContext["files"] | undefined;
    const report = await runConformance(contract, provider, {
      setup: async (_provider, ctx) => {
        suiteCtx = ctx;
        suiteFiles = ctx.files;
        (ctx.correlation as { principalId: string }).principalId = "user-1";
        (ctx as unknown as { config: Record<string, unknown> }).config = {
          principal_name: "User One",
          principal_email: OWNER_MAIL,
          principal_role: "owner",
        };
      },
      prepare: async (caseId) => {
        const ctx = suiteCtx;
        if (ctx === undefined) return;
        for (const entity of ["invitation", "circle_member", "comment", "suggestion", "validation", "shared_record", "joined_circle"]) {
          await ctx.db.delete(entity, {});
        }
        (ctx.correlation as { principalId: string }).principalId = "user-1";
        const mutable = ctx as unknown as { files: ModuleContext["files"] };
        if (caseId === "circle.publish_record#error:store_unavailable") {
          const files = suiteFiles;
          if (files === undefined) throw new Error("no files port");
          mutable.files = {
            ...files,
            put: async () =>
              err(makeError({
                class: "upstream_unavailable",
                code: "files.unavailable",
                userMessage: "The cloud store is offline.",
                operatorDetail: "files.unavailable: shared/",
                retryable: true,
              })),
          } as ModuleContext["files"];
        } else if (suiteFiles !== undefined) {
          mutable.files = suiteFiles;
        }
        if (caseId === "circle.invite_member#example:default") {
          await insert(ctx, "invitation", { day_log_id: "d-x", email: "seed@example.com", status: "open", invited_by: "user-1", created_at: AT, op_id: "op-1" });
        }
        if (caseId === "circle.invite_member#error:conflict") {
          await insert(ctx, "invitation", { day_log_id: "id-1", email: "friend@example.org", status: "open", invited_by: "user-1", created_at: AT, op_id: "seed-conflict" });
        }
        if (caseId === "circle.accept_invitation#example:default" || caseId === "circle.accept_invitation#error:rejected") {
          await seedId(ctx, "invitation", { day_log_id: "id-1", email: OWNER_MAIL, status: "open", invited_by: "user-1", created_at: AT, op_id: "seed-1" }, "id-1");
        }
        if (caseId === "circle.remove_member#example:default") {
          await seedMember(ctx, "id-1", "user-1", "owner");
          await seedId(ctx, "circle_member", { day_log_id: "id-1", principal_id: "p-ana", display_name: "Ana", role: "member", since: AT, op_id: "seed-1" }, "id-1");
        }
        if (caseId === "circle.remove_comment#example:default" || caseId === "circle.remove_comment#error:rejected") {
          const author = caseId === "circle.remove_comment#example:default" ? "user-1" : "p-ana";
          await seedId(ctx, "comment", { specimen_id: "s-1", text: "One sentence.", author_id: author, author_name: "Who", occurred_at: AT, removed: false, op_id: "seed-1" }, "id-1");
        }
        if (caseId === "circle.validate_record#example:default" || caseId === "circle.validate_record#error:conflict") {
          await seedMember(ctx, "d-1", "user-1", "member");
          await seedShared(ctx, "id-1", "d-1", "seed-1");
        }
        if (caseId === "circle.validate_record#error:conflict") {
          await insert(ctx, "validation", { specimen_id: "id-1", author_id: "user-1", author_name: "User One", occurred_at: AT, op_id: "seed-1" });
        }
        if (caseId === "circle.share_scope#example:default") {
          await seedMember(ctx, "id-1", "user-1", "owner");
          await seedShared(ctx, "id-1", "id-1", "seed-1", true);
        }
        if (caseId === "circle.share_scope#example:empty") {
          await seedShared(ctx, "id-9", "id-9", "seed-9");
        }
        if (caseId === "circle.publish_record#example:default") {
          await seedShared(ctx, "key-2", "key-1", "op-1");
        }
        if (caseId === "circle.withdraw_shared#error:store_unavailable") {
          await insert(ctx, "shared_record", {
            record_key: "key-9",
            day_log_key: "key-1",
            day_log_name: "Walk",
            place_name: "",
            day: AT,
            revision: 1,
            name: "Oak",
            rank: "species",
            state: "confirmed",
            lane: "in_cloud",
            sensitive: false,
            traits_json: "[]",
            photos_json: JSON.stringify([{ artifactId: "art-1", organ: "leaf", width: 1, height: 1, licence: "CC-BY", attribution: "Owner" }]),
            licence: "CC-BY",
            owner_name: "Owner",
            op_id: "seed-1",
          });
        }
        if (caseId === "circle.read_shared#example:default") {
          await seedShared(ctx, "key-2", "key-1", "seed-1");
        }
        if (REJECTED.includes(caseId)) {
          (ctx.correlation as { principalId: string }).principalId = "";
        }
      },
    });
    expect(report.cases.filter((entry) => !entry.ok)).toEqual([]);
    expect(formatConformance(report).filter((line) => line.startsWith("FAIL"))).toEqual([]);
  });
});
