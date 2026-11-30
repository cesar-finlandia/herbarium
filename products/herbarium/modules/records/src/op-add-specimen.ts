import { isErr, ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { contract as placesContract } from "../../places/contract/index.js";
import { missing, nowIso } from "./common.js";
import { specimenHead } from "./head.js";
import type { In, Out } from "./types.js";

export async function addSpecimen(
  ctx: ModuleContext,
  input: In<"add_specimen">,
): Promise<Result<Out<"add_specimen">>> {
  const replayed = await ctx.db.select("specimen", { op_id: input.opId });
  if (replayed.status !== "ok") throw new Error("records.db: select specimen failed");
  const replay = replayed.value[0];
  if (replay !== undefined) return ok({ specimen: specimenHead(replay) });
  const parents = await ctx.db.select("day_log", { id: input.dayLogId });
  if (parents.status !== "ok") throw new Error("records.db: select day_log failed");
  const parent = parents.value[0];
  if (parent === undefined) return missing("day_log");
  const policy = await ctx.client(placesContract).sensitive_policy({ sensitive: input.sensitive });
  if (isErr(policy)) return policy;
  const created = nowIso();
  const made = await ctx.db.insert("specimen", {
    day_log_id: input.dayLogId, created_at: created, photo_count: 0, state: "draft",
    sensitive: input.sensitive, cloud_allowed: policy.value.allowCloud, lane: "",
    name: "", rank: "", taxon_id: "", family: "", tie_resolved: false, tie_lane: "",
    reject_note: "", revision: 1, last_save_op: "", sync_key: crypto.randomUUID(),
    cell: "", credits: "", op_id: input.opId,
  });
  if (made.status !== "ok") throw new Error("records.db: insert specimen failed");
  const count = Number(parent["specimen_count"]) + 1;
  await ctx.db.update("day_log", { id: input.dayLogId }, { specimen_count: count });
  return ok({ specimen: specimenHead(specimenRow(made.value.id, input, created)) });
}

function specimenRow(
  id: string,
  input: In<"add_specimen">,
  created: string,
): Record<string, unknown> {
  return {
    id,
    day_log_id: input.dayLogId,
    created_at: created,
    photo_count: 0,
    state: "draft",
    lane: "",
    name: "",
    rank: "",
    sensitive: input.sensitive,
  };
}
