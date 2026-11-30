import { describe, expect, it } from "vitest";
import type { ModuleContext, ProviderImpl } from "@fp/contract";
import { formatConformance, runConformance } from "@fp/contract/testkit";
import { err, makeError, ok } from "@fp/kernel";
import { contract } from "../contract/index.js";
import { provider } from "../src/provider.js";

const ENTITIES = ["sync_item", "outing_target", "confirmation", "trait_record", "photo", "specimen", "day_log"];

function dependencies(): Record<string, ProviderImpl> {
  const keys: ProviderImpl = {
    operations: {
      get_species: async (input: { taxonId: string }) =>
        ok({
          page: {
            head: {
              id: input.taxonId,
              names: { name: "Quercus robur" },
              facts: { rank: "species", family: "Fagaceae", stats: { photoCount: 0, hasStatus: true } },
            },
            body: { traits: [], similar: [] },
            credits: ["Oak key by A. Uthor."],
          },
        }),
    },
  };
  const places: ProviderImpl = {
    operations: {
      sensitive_policy: async () =>
        ok({ keepCoordinates: true, allowCloud: true, shareCoordinates: true }),
      strip_exif_rules: async () => ok({ location: "stripped", fields: ["gps"] }),
      coarse_point: async () => ok({ cell: "g100:45000:23000", coarse: true }),
    },
  };
  return { keys, places };
}

async function retarget(ctx: ModuleContext, entity: string, id: string): Promise<void> {
  const rows = await ctx.db.select(entity, {});
  if (rows.status !== "ok" || rows.value[0] === undefined) throw new Error(`seed ${entity} failed`);
  await ctx.db.update(entity, { id: String(rows.value[0]["id"]) }, { id });
}

async function seedDay(ctx: ModuleContext): Promise<void> {
  const made = await ctx.db.insert("day_log", {
    name: "Walk",
    place_name: "",
    day: "2026-11-24T09:00:00.000Z",
    specimen_count: 0,
    op_id: "op-seed",
  });
  if (made.status !== "ok") throw new Error("seed day_log failed");
  await retarget(ctx, "day_log", "id-1");
}

async function seedSpecimen(ctx: ModuleContext, patch: Record<string, unknown> = {}): Promise<void> {
  const made = await ctx.db.insert("specimen", {
    day_log_id: "id-1",
    created_at: "2026-11-24T09:00:00.000Z",
    photo_count: 0,
    state: "draft",
    sensitive: false,
    cloud_allowed: true,
    lane: "",
    name: "",
    rank: "",
    taxon_id: "",
    family: "",
    tie_resolved: false,
    tie_lane: "",
    reject_note: "",
    revision: 1,
    last_save_op: "",
    op_id: "op-seed",
    ...patch,
  });
  if (made.status !== "ok") throw new Error("seed specimen failed");
  await retarget(ctx, "specimen", "id-1");
}

async function seedPhoto(ctx: ModuleContext): Promise<void> {
  const made = await ctx.db.insert("photo", {
    specimen_id: "id-1",
    ref: "photo-1",
    organ: "leaf",
    width: 10,
    height: 10,
    stripped_count: 1,
    op_id: "op-seed",
  });
  if (made.status !== "ok") throw new Error("seed photo failed");
  await retarget(ctx, "photo", "id-1");
}

async function seedDayOnly(ctx: ModuleContext): Promise<void> {
  await seedDay(ctx);
}

async function seedSpecimenOnly(ctx: ModuleContext): Promise<void> {
  await seedSpecimen(ctx);
}

async function seedOrgan(ctx: ModuleContext): Promise<void> {
  await seedSpecimen(ctx);
  await seedPhoto(ctx);
}

async function seedAwaiting(ctx: ModuleContext): Promise<void> {
  await seedSpecimen(ctx, { state: "awaiting", lane: "on_device" });
}

async function seedFull(ctx: ModuleContext): Promise<void> {
  await seedSpecimen(ctx, { photo_count: 6 });
}

const SEEDERS: Record<string, (ctx: ModuleContext) => Promise<void>> = {
  "records.add_specimen#example:default": seedDayOnly,
  "records.attach_photo#example:default": seedSpecimenOnly,
  "records.attach_photo#error:rejected": seedFull,
  "records.set_organ_tag#example:default": seedOrgan,
  "records.save_traits#example:default": seedSpecimenOnly,
  "records.confirm_species#example:default": seedAwaiting,
  "records.confirm_species#error:conflict": seedSpecimenOnly,
  "records.reject_with_note#example:default": seedSpecimenOnly,
  "records.set_outing_sheet#example:default": seedDayOnly,
  "records.outing_progress#example:default": seedDayOnly,
  "records.export_record_pack#example:default": seedDayOnly,
  "records.export_darwin_core#example:default": seedDayOnly,
  "records.queue_pending_sync#example:default": seedSpecimenOnly,
  "records.get_record#example:default": seedSpecimenOnly,
};

describe("records conformance", () => {
  it("the records provider passes its conformance suite", async () => {
    let suiteCtx: ModuleContext | undefined;
    let suiteFiles: ModuleContext["files"] | undefined;
    const report = await runConformance(contract, (ctx) => provider(ctx), {
      dependencies: dependencies(),
      setup: async (_provider, ctx) => {
        suiteCtx = ctx;
        suiteFiles = ctx.files;
      },
      prepare: async (caseId) => {
        const ctx = suiteCtx;
        if (ctx === undefined) return;
        for (const entity of ENTITIES) await ctx.db.delete(entity, {});
        const mutable = ctx as unknown as { files: ModuleContext["files"] };
        if (
          caseId === "records.sync_with_store#error:store_unavailable"
          || caseId === "records.delete_records#error:store_unavailable"
        ) {
          const files = suiteFiles;
          if (files === undefined) throw new Error("no files port");
          mutable.files = {
            ...files,
            list: async () =>
              err(makeError({
                class: "upstream_unavailable",
                code: "store.unavailable",
                userMessage: "The cloud store is offline.",
                operatorDetail: "store.unavailable: sync/",
                retryable: true,
              })),
          } as ModuleContext["files"];
        } else if (suiteFiles !== undefined) {
          mutable.files = suiteFiles;
        }
        const seed = SEEDERS[caseId];
        if (seed !== undefined) await seed(ctx);
      },
    });
    expect({
      failed: report.failed,
      failures: formatConformance(report).filter((line) => line.startsWith("FAIL")),
      operations: report.operationsCovered,
      errors: report.errorsCovered,
    }).toEqual({ failed: 0, failures: [], operations: 19, errors: 16 });
  });
});
