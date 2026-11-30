import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { isErr, ok } from "@fp/kernel";
import { contract as recordsContract } from "../../records/contract/index.js";
import { contract as rulesContract } from "../../rules/contract/index.js";
import { contract as runsContract } from "../../runs/contract/index.js";
import { chooseLane } from "./lane.js";
import { mapDownstream, refuse } from "./common.js";
import { queueSync } from "./queue-sync.js";
import { extractorPrompt, parseJsonObject } from "./prompts.js";
import type { Out } from "./types.js";

export type IdentifyProvenance = Out<"identify_specimen">["provenance"];
export type StoredReading = {
  traits: { trait: string; value: string }[];
  provenance: IdentifyProvenance;
  tied: boolean;
};
export type IdentifyPhoto = { ref: string; meta: { organ: string } };
export type IdentifyJob = {
  ctx: ModuleContext;
  opId: string;
  specimenId: string;
  photos: IdentifyPhoto[];
  sensitive: boolean;
  runId: string;
  calls: number;
  traits: { trait: string; value: string }[];
  provenance?: IdentifyProvenance;
};

export async function loadIdentify(ctx: ModuleContext, specimenId: string) {
  const records = ctx.client(recordsContract);
  const record = await records.get_record({ specimenId });
  if (isErr(record)) return mapDownstream(record);
  if (record.value.detail.body.photos.length === 0) {
    return refuse("no photographs");
  }
  const body = record.value.detail.body;
  const stored: StoredReading | undefined =
    body.traits.length > 0 && record.value.provenance !== undefined
      ? {
          traits: body.traits.map((t) => ({ trait: t.trait, value: t.value })),
          provenance: record.value.provenance,
          tied: record.value.detail.head.status.flags.state === "tied",
        }
      : undefined;
  return ok({
    photos: record.value.detail.body.photos,
    sensitive: record.value.detail.head.status.flags.sensitive,
    stored,
  });
}

export async function openIdentifyRun(
  ctx: ModuleContext,
  opId: string,
  specimenId: string,
  sensitive: boolean,
) {
  const runs = ctx.client(runsContract);
  const firstChoice = await chooseLane(ctx, { tie: false, sensitive });
  if (isErr(firstChoice)) return firstChoice;
  const started = await runs.start_run({
    opId: `${opId}:run`,
    specimenIds: [specimenId],
    mode: firstChoice.value.mode,
  });
  if (isErr(started)) return mapDownstream(started);
  return ok({ runId: started.value.runId });
}

export function parseTraitItems(
  text: string,
  organ: string,
): { trait: string; value: string }[] {
  const parsed = parseJsonObject(text);
  const raw =
    parsed !== null && Array.isArray(parsed["traits"])
      ? (parsed["traits"] as { trait?: unknown; value?: unknown }[])
      : [];
  const traits: { trait: string; value: string }[] = [];
  for (const item of raw) {
    if (typeof item.trait !== "string") continue;
    if (typeof item.value !== "string") continue;
    if (item.value === "" || item.value === "unseen") continue;
    const name = item.trait.includes(".")
      ? item.trait
      : `${organ}.${item.trait}`;
    traits.push({ trait: name, value: item.value });
  }
  return traits;
}

export async function extractPhotoTraits(job: IdentifyJob, photo: IdentifyPhoto) {
  job.calls += 1;
  const runs = job.ctx.client(runsContract);
  const choice = await chooseLane(job.ctx, {
    tie: false,
    sensitive: job.sensitive,
  });
  if (isErr(choice)) return choice;
  if (choice.value.lane === undefined) {
    const detail =
      choice.value.state === "" ? "no lane available" : choice.value.state;
    return refuse(detail);
  }
  const call = await runs.record_call({
    opId: `${job.opId}:${job.calls}`,
    runId: job.runId,
    role: "extractor",
    lane: choice.value.lane,
    prompt: extractorPrompt(photo.ref, photo.meta.organ),
    sensitive: job.sensitive,
  });
  if (isErr(call)) return mapDownstream(call);
  const traits = parseTraitItems(call.value.text, photo.meta.organ);
  return ok({ traits, provenance: call.value.provenance });
}

export async function extractAllTraits(job: IdentifyJob) {
  const seen = new Set<string>();
  for (const photo of job.photos) {
    const one = await extractPhotoTraits(job, photo);
    if (isErr(one)) return one;
    for (const t of one.value.traits) {
      if (seen.has(t.trait)) continue;
      seen.add(t.trait);
      if (job.traits.length < 50) job.traits.push(t);
    }
    job.provenance = one.value.provenance;
  }
  if (job.provenance === undefined) return refuse("no lane available");
  return ok({ traits: job.traits, provenance: job.provenance });
}

export async function separatingTraitFor(
  separate: (input: {
    candidateIds: string[];
  }) => Promise<Result<{ trait?: string }>>,
  admitted: {
    candidates: { names: { taxonId: string } }[];
    tie: boolean;
    rank?: string;
  },
): Promise<Result<string | undefined>> {
  if (admitted.candidates.length < 2) return ok(undefined);
  if (!admitted.tie && admitted.rank === "species") return ok(undefined);
  const separated = await separate({
    candidateIds: admitted.candidates.map((c) => c.names.taxonId),
  });
  if (separated.status === "error") return mapDownstream(separated);
  return ok(separated.value.trait);
}

type Admission = {
  candidates: Out<"identify_specimen">["candidates"];
  rank?: string;
  taxonId?: string;
  tie: boolean;
};

export async function saveAdmission(
  job: IdentifyJob,
  provenance: IdentifyProvenance,
  admitted: Admission,
): Promise<Result<Out<"identify_specimen">>> {
  const records = job.ctx.client(recordsContract);
  const runs = job.ctx.client(runsContract);
  const saved = await records.save_traits({
    opId: `${job.opId}:save`,
    specimenId: job.specimenId,
    traits: job.traits,
    provenance,
    tie: admitted.tie,
  });
  if (isErr(saved)) return mapDownstream(saved);
  const queued = await queueSync(job.ctx, job.opId, job.specimenId);
  if (isErr(queued)) return queued;
  const outcome =
    admitted.rank === undefined ? "none:" : `${admitted.rank}:${admitted.taxonId ?? ""}`;
  await runs.finish_run({ opId: `${job.opId}:fin`, runId: job.runId, outcome });
  const out: Out<"identify_specimen"> = {
    candidates: admitted.candidates,
    tie: admitted.tie,
    provenance,
  };
  if (admitted.rank !== undefined) out.rank = admitted.rank as Out<"identify_specimen">["rank"];
  return ok(out);
}

export async function admitAndSaveIdentify(
  job: IdentifyJob,
  provenance: IdentifyProvenance,
): Promise<Result<Out<"identify_specimen">>> {
  const rules = job.ctx.client(rulesContract);
  const runs = job.ctx.client(runsContract);
  const admitted = await rules.admit_rank({ traits: job.traits });
  if (isErr(admitted)) return mapDownstream(admitted);
  if (job.traits.length === 0) {
    await runs.finish_run({ opId: `${job.opId}:fin`, runId: job.runId, outcome: "none:" });
    return ok({ candidates: [], tie: false, provenance });
  }
  const out = await saveAdmission(job, provenance, admitted.value);
  if (isErr(out)) return out;
  // Amended 2026-11-28 (CCR-037 step 7, RULE-02, UC-13): when the admission
  // leaves work for the person (a tie, or a rank above species) with at least
  // two candidates, name the trait that would separate them.
  const separated = await separatingTraitFor(
    (input) => rules.next_separating_trait(input),
    admitted.value,
  );
  if (separated.status === "error") return separated;
  if (separated.value !== undefined) out.value.separatingTrait = separated.value;
  return out;
}
