import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import { contract as rulesContract } from "../../rules/contract/index.js";
import {
  fallbackProvenance,
  loadTie,
  openResolveRun,
  probeTrait,
  repairRounds,
  type ResolveJob,
  type ResolvePhoto,
} from "./op-resolve-tie-steps.js";
import { saveRepairResolved } from "./op-resolve-tie-cloud.js";
import { mapDownstream } from "./common.js";
import type { In } from "./types.js";

export async function prepareResolve(ctx: ModuleContext, input: In<"resolve_tie">) {
  const loaded = await loadTie(ctx, input.specimenId);
  if (loaded.status === "error") return loaded;
  const run = await openResolveRun(ctx, input.opId, input.specimenId, loaded.value.sensitive);
  if (run.status === "error") return run;
  const job: ResolveJob = {
    ctx,
    opId: input.opId,
    specimenId: input.specimenId,
    traits: loaded.value.traits,
    photos: loaded.value.photos,
    sensitive: loaded.value.sensitive,
    runId: run.value.runId,
    calls: 0,
    candidates: [],
    outcome: "none:",
  };
  return ok(job);
}

export async function repairAndSettle(
  job: ResolveJob,
  fail: (outcome: string) => Promise<unknown>,
) {
  const repaired = await repairLoop(job, repairRounds(job.ctx));
  if (repaired.status === "error") {
    await fail("failed");
    return repaired;
  }
  const settled = await settleTie(job);
  if (settled.status === "error") {
    await fail("failed");
    return settled;
  }
  return settled;
}

export function pickPhoto(
  photos: ResolvePhoto[],
  traitName: string,
): ResolvePhoto | undefined {
  if (!traitName.includes(".")) return photos[0];
  const organ = traitName.slice(0, traitName.indexOf("."));
  return photos.find((p) => p.meta.organ === organ);
}

export async function repairRound(job: ResolveJob) {
  const rules = job.ctx.client(rulesContract);
  const admitted = await rules.admit_rank({ traits: job.traits });
  if (admitted.status === "error") return mapDownstream(admitted);
  if (!admitted.value.tie) return ok({ stop: true as const });
  job.candidates = admitted.value.candidates;
  const separated = await rules.next_separating_trait({
    candidateIds: job.candidates.map((c) => c.names.taxonId),
  });
  if (separated.status === "error") return mapDownstream(separated);
  if (separated.value.trait === undefined) return ok({ stop: true as const });
  const photo = pickPhoto(job.photos, separated.value.trait);
  if (photo === undefined) return ok({ stop: true as const });
  const names = job.candidates.map((c) => c.names.name);
  const probed = await probeTrait(job, photo, separated.value.trait, names);
  if (probed.status === "error") return probed;
  return ok({ stop: probed.value.stop });
}

export async function repairLoop(job: ResolveJob, rounds: number) {
  for (let round = 1; round <= rounds; round += 1) {
    const done = await repairRound(job);
    if (done.status === "error") return done;
    if (done.value.stop) break;
  }
  return ok({ calls: job.calls });
}

export async function settleTie(job: ResolveJob) {
  const rules = job.ctx.client(rulesContract);
  const admitted = await rules.admit_rank({ traits: job.traits });
  if (admitted.status === "error") return mapDownstream(admitted);
  job.outcome =
    admitted.value.rank === undefined
      ? "none:"
      : `${admitted.value.rank}:${admitted.value.taxonId ?? ""}`;
  job.candidates = admitted.value.candidates;
  if (!admitted.value.tie) {
    const proven = job.provenance ?? fallbackProvenance();
    const saved = await saveRepairResolved(job, proven);
    if (saved.status === "error") return saved;
    return ok({ settled: true as const, proven });
  }
  return ok({ settled: false as const });
}

export function tieVerdict(candidates: { names: { name: string } }[]): string {
  const first = candidates[0];
  const name = first === undefined ? "a species" : first.names.name;
  return `The traits now point to ${name}.`;
}
