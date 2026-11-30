import { isErr, ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { clash, missing } from "./common.js";
import { specimenHead } from "./head.js";
import type { In, Out } from "./types.js";

function traitRow(
  input: In<"save_traits">,
  trait: In<"save_traits">["traits"][number],
): Record<string, unknown> {
  return {
    specimen_id: input.specimenId,
    trait: trait.trait,
    value: trait.value,
    unit: trait.unit ?? "",
    lane: input.provenance.via.lane,
    model: input.provenance.via.model,
    cost_micros: input.provenance.cost.costMicros,
    call_id: input.provenance.cost.callId ?? "",
    at: input.provenance.at,
  };
}

function savedPatch(
  specimen: Record<string, unknown>,
  input: In<"save_traits">,
): Record<string, unknown> {
  const state = input.tie === true ? "tied" : "awaiting";
  const resolved = specimen["state"] === "tied" && state === "awaiting";
  const lane = input.provenance.via.lane;
  return {
    state,
    lane,
    tie_resolved: resolved ? true : specimen["tie_resolved"] === true,
    tie_lane: resolved ? lane : String(specimen["tie_lane"] ?? ""),
  };
}

export async function saveTraits(
  ctx: ModuleContext,
  input: In<"save_traits">,
): Promise<Result<Out<"save_traits">>> {
  const found = await ctx.db.select("specimen", { id: input.specimenId });
  if (found.status !== "ok") throw new Error("records.db: select specimen failed");
  const specimen = found.value[0];
  if (specimen === undefined) return missing("specimen");
  if (specimen["last_save_op"] === input.opId) return ok({ specimen: specimenHead(specimen) });
  if (specimen["state"] === "confirmed") return clash("confirmed record");
  const removed = await ctx.db.delete("trait_record", { specimen_id: input.specimenId });
  if (removed.status !== "ok") throw new Error("records.db: delete trait_record failed");
  for (const trait of input.traits) {
    const made = await ctx.db.insert("trait_record", traitRow(input, trait));
    if (isErr(made)) throw new Error("records.db: insert trait_record failed");
  }
  const revision = Number(specimen["revision"]) + 1;
  await ctx.db.update("specimen", { id: input.specimenId }, {
    ...savedPatch(specimen, input),
    last_save_op: input.opId,
    reject_note: "",
    revision,
  });
  const reread = await ctx.db.select("specimen", { id: input.specimenId });
  if (reread.status !== "ok") throw new Error("records.db: select specimen failed");
  return ok({ specimen: specimenHead(reread.value[0] as Record<string, unknown>) });
}
