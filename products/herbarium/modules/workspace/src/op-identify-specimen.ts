import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { isErr, ok } from "@fp/kernel";
import { contract as rulesContract } from "../../rules/contract/index.js";
import { contract as runsContract } from "../../runs/contract/index.js";
import { mapDownstream } from "./common.js";
import {
  admitAndSaveIdentify,
  extractAllTraits,
  loadIdentify,
  openIdentifyRun,
  separatingTraitFor,
  type IdentifyJob,
  type StoredReading,
} from "./op-identify-specimen-steps.js";
import type { In, Out } from "./types.js";

async function answerStored(
  ctx: ModuleContext,
  stored: StoredReading,
): Promise<Result<Out<"identify_specimen">>> {
  const rules = ctx.client(rulesContract);
  const admitted = await rules.admit_rank({ traits: stored.traits });
  if (isErr(admitted)) return mapDownstream(admitted);
  const separated = await separatingTraitFor(
    (input) => rules.next_separating_trait(input),
    admitted.value,
  );
  if (isErr(separated)) return separated;
  const out: Out<"identify_specimen"> = {
    candidates: admitted.value.candidates,
    tie: stored.tied,
    provenance: stored.provenance,
  };
  if (admitted.value.rank !== undefined)
    out.rank = admitted.value.rank as Out<"identify_specimen">["rank"];
  if (separated.value !== undefined) out.separatingTrait = separated.value;
  return ok(out);
}

export async function identifySpecimen(
  ctx: ModuleContext,
  input: In<"identify_specimen">,
): Promise<Result<Out<"identify_specimen">>> {
  const loaded = await loadIdentify(ctx, input.specimenId);
  if (isErr(loaded)) return loaded;
  if (loaded.value.stored !== undefined)
    return answerStored(ctx, loaded.value.stored);
  const run = await openIdentifyRun(ctx, input.opId, input.specimenId, loaded.value.sensitive);
  if (isErr(run)) return run;
  const job: IdentifyJob = {
    ctx,
    opId: input.opId,
    specimenId: input.specimenId,
    photos: loaded.value.photos,
    sensitive: loaded.value.sensitive,
    runId: run.value.runId,
    calls: 0,
    traits: [],
  };
  const runs = ctx.client(runsContract);
  const fin = `${input.opId}:fin`;
  const fail = (outcome: string) => runs.finish_run({ opId: fin, runId: job.runId, outcome });
  const ext = await extractAllTraits(job);
  if (isErr(ext)) {
    await fail("failed");
    return ext;
  }
  const done = await admitAndSaveIdentify(job, ext.value.provenance);
  if (isErr(done)) {
    await fail("failed");
    return done;
  }
  return done;
}
