import type { ModuleContext } from "@fp/contract";
import { ok } from "@fp/kernel";
import { contract as recordsContract } from "../../records/contract/index.js";
import { contract as rulesContract } from "../../rules/contract/index.js";
import { contract as runsContract } from "../../runs/contract/index.js";
import { mapDownstream, nowIso, refuse } from "./common.js";
import { chooseLane } from "./lane.js";
import { actorPrompt } from "./prompts.js";
import { parseTraitItems } from "./op-identify-specimen-steps.js";
import type { Out } from "./types.js";

export type ResolveProvenance = Out<"resolve_tie">["provenance"];
export type ResolvePhoto = { ref: string; meta: { organ: string } };
export type ResolveCandidate = { names: { taxonId: string; name: string } };
export type ResolveJob = {
  ctx: ModuleContext;
  opId: string;
  specimenId: string;
  traits: { trait: string; value: string }[];
  photos: ResolvePhoto[];
  sensitive: boolean;
  runId: string;
  calls: number;
  provenance?: ResolveProvenance;
  candidates: ResolveCandidate[];
  outcome: string;
};

export function fallbackProvenance(): ResolveProvenance {
  return {
    via: { lane: "on_device", model: "field-guide" },
    cost: { costMicros: 0 },
    at: nowIso(),
  };
}

export function repairRounds(ctx: ModuleContext): number {
  try {
    const raw: unknown = ctx.config["repair_rounds_max"];
    if (typeof raw !== "number") return 2;
    if (!Number.isInteger(raw) || raw < 0 || raw > 4) return 2;
    return raw;
  } catch {
    return 2;
  }
}

export async function loadTie(ctx: ModuleContext, specimenId: string) {
  const records = ctx.client(recordsContract);
  const record = await records.get_record({ specimenId });
  if (record.status === "error") return mapDownstream(record);
  if (record.value.detail.head.status.flags.state !== "tied") {
    return refuse("the record is not tied");
  }
  return ok({
    traits: record.value.detail.body.traits.map((t) => ({
      trait: t.trait,
      value: t.value,
    })),
    photos: record.value.detail.body.photos,
    sensitive: record.value.detail.head.status.flags.sensitive,
  });
}

export async function openResolveRun(
  ctx: ModuleContext,
  opId: string,
  specimenId: string,
  sensitive: boolean,
) {
  const runs = ctx.client(runsContract);
  const firstChoice = await chooseLane(ctx, { tie: false, sensitive });
  if (firstChoice.status === "error") return firstChoice;
  const started = await runs.start_run({
    opId: `${opId}:run`,
    specimenIds: [specimenId],
    mode: firstChoice.value.mode,
  });
  if (started.status === "error") return mapDownstream(started);
  return ok({ runId: started.value.runId });
}

export function applyTrait(
  traits: { trait: string; value: string }[],
  traitName: string,
  value: string,
) {
  const at = traits.findIndex((t) => t.trait === traitName);
  if (at === -1) traits.push({ trait: traitName, value });
  else traits[at] = { trait: traitName, value };
}

export async function probeTrait(
  job: ResolveJob,
  photo: ResolvePhoto,
  traitName: string,
  candidateNames: string[],
) {
  job.calls += 1;
  const runs = job.ctx.client(runsContract);
  const choice = await chooseLane(job.ctx, {
    tie: false,
    sensitive: job.sensitive,
  });
  if (choice.status === "error") return choice;
  if (choice.value.lane === undefined) return ok({ stop: true as const });
  const call = await runs.record_call({
    opId: `${job.opId}:${job.calls}`,
    runId: job.runId,
    role: "actor",
    lane: choice.value.lane,
    prompt: actorPrompt(photo.ref, photo.meta.organ, traitName, candidateNames),
    sensitive: job.sensitive,
  });
  if (call.status === "error") {
    // Amended DP-WORKSPACE-01 (C-011 §2): no lane can run the actor, so the
    // repair stops as for a choice with no lane, and step 3 follows.
    if (call.error.code === "runs.model_unavailable") return ok({ stop: true as const });
    return mapDownstream(call);
  }
  const found = parseTraitItems(call.value.text, photo.meta.organ).find(
    (i) => i.trait === traitName,
  );
  if (found !== undefined) {
    applyTrait(job.traits, traitName, found.value);
  }
  job.provenance = call.value.provenance;
  return ok({ stop: false as const });
}
