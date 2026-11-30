import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { ok } from "@fp/kernel";
import { contract as runsContract } from "../../runs/contract/index.js";
import { chooseLane } from "./lane.js";
import { queueSync } from "./queue-sync.js";
import {
  closeReasoner,
  keepSensitive,
  openCloudCase,
  queueTie,
} from "./op-resolve-tie-cloud.js";
import {
  prepareResolve,
  repairAndSettle,
  tieVerdict,
} from "./op-resolve-tie-repair.js";
import type { ResolveJob } from "./op-resolve-tie-steps.js";
import type { In, Out } from "./types.js";

export async function resolveTie(
  ctx: ModuleContext,
  input: In<"resolve_tie">,
): Promise<Result<Out<"resolve_tie">>> {
  const job = await prepareResolve(ctx, input);
  if (job.status === "error") return job;
  const runs = ctx.client(runsContract);
  const fin = `${input.opId}:fin`;
  const fail = (outcome: string) =>
    runs.finish_run({ opId: fin, runId: job.value.runId, outcome });
  // Amended DP-WORKSPACE-01 (C-011 §2): the repair runs whenever its actor can
  // run, with no connection and at the daily cap too. probeTrait stops the
  // repair when the actor has no lane (no lane choice, or the model is
  // unavailable); every other actor error returns as before.
  const settled = await repairAndSettle(job.value, fail);
  if (settled.status === "error") return settled;
  if (settled.value.settled) {
    const queued = await queueSync(ctx, input.opId, job.value.specimenId);
    if (queued.status === "error") return queued;
    return ok({
      verdict: tieVerdict(job.value.candidates),
      citations: [],
      plate: [],
      queued: false,
      provenance: settled.value.proven,
    });
  }
  return escalateAndClose(job.value, fail);
}

export async function escalateTie(job: ResolveJob): Promise<Result<Out<"resolve_tie">>> {
  const choice = await chooseLane(job.ctx, {
    tie: true,
    sensitive: job.sensitive,
  });
  if (choice.status === "error") return choice;
  if (job.sensitive) return keepSensitive(job);
  // F-43-53: escalation IS the cloud second opinion. Without an in_cloud lane
  // (offline, capped, device-only) no cloud call may run, so queue and say so.
  if (choice.value.lane !== "in_cloud") return queueTie(job, choice.value);
  const opened = await openCloudCase(job);
  if (opened.status === "error") return opened;
  return closeReasoner(job, opened.value);
}

export async function escalateAndClose(
  job: ResolveJob,
  fail: (outcome: string) => Promise<unknown>,
): Promise<Result<Out<"resolve_tie">>> {
  const esc = await escalateTie(job);
  if (esc.status === "error") {
    await fail("failed");
    return esc;
  }
  const queued = await queueSync(job.ctx, job.opId, job.specimenId);
  if (queued.status === "error") return queued;
  return esc;
}
