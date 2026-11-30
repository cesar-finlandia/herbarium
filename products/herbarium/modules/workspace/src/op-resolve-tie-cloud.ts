import type { Result } from "@fp/kernel";
import { ok } from "@fp/kernel";
import { contract as keysContract } from "../../keys/contract/index.js";
import { contract as recordsContract } from "../../records/contract/index.js";
import { contract as rulesContract } from "../../rules/contract/index.js";
import { contract as runsContract } from "../../runs/contract/index.js";
import { chooseLane } from "./lane.js";
import { mapDownstream, refuse } from "./common.js";
import {
  fallbackProvenance,
  type ResolveCandidate,
  type ResolveJob,
  type ResolveProvenance,
} from "./op-resolve-tie-steps.js";
import { reasonerPrompt } from "./prompts.js";
import {
  parseReasonerAnswer,
  type ReasonedAnswer,
} from "./op-resolve-tie-answer.js";
import type { Out } from "./types.js";

export async function fetchSections(
  job: ResolveJob,
  first: ResolveCandidate,
  second: ResolveCandidate,
) {
  const keys = job.ctx.client(keysContract);
  const sectionA = await keys.rule_sections({ taxonId: first.names.taxonId });
  if (sectionA.status === "error") return mapDownstream(sectionA);
  const sectionB = await keys.rule_sections({ taxonId: second.names.taxonId });
  if (sectionB.status === "error") return mapDownstream(sectionB);
  const linesA = sectionA.value.cites.map(
    (c) => `[${c.packId}:${c.section}] ${c.quote}`,
  );
  const linesB = sectionB.value.cites.map(
    (c) => `[${c.packId}:${c.section}] ${c.quote}`,
  );
  return ok({ linesA, linesB });
}

export async function reasonerCall(
  job: ResolveJob,
  first: ResolveCandidate,
  second: ResolveCandidate,
  lines: { linesA: string[]; linesB: string[] },
) {
  const runs = job.ctx.client(runsContract);
  job.calls += 1;
  const call = await runs.record_call({
    opId: `${job.opId}:${job.calls}`,
    runId: job.runId,
    role: "reasoner",
    lane: "in_cloud",
    prompt: reasonerPrompt(
      job.traits,
      { name: first.names.name, lines: lines.linesA },
      { name: second.names.name, lines: lines.linesB },
    ),
    sensitive: job.sensitive,
  });
  if (call.status === "error") return mapDownstream(call);
  return ok({
    parsed: parseReasonerAnswer(call.value.text),
    provenance: call.value.provenance,
  });
}

export async function saveRefused(
  job: ResolveJob,
  provenance: ResolveProvenance,
) {
  const records = job.ctx.client(recordsContract);
  const saved = await records.save_traits({
    opId: `${job.opId}:save`,
    specimenId: job.specimenId,
    traits: job.traits,
    provenance,
    tie: true,
  });
  if (saved.status === "error") return mapDownstream(saved);
  return ok({ saved: true as const });
}

export async function saveRepairResolved(
  job: ResolveJob,
  proven: ResolveProvenance,
) {
  const records = job.ctx.client(recordsContract);
  const runs = job.ctx.client(runsContract);
  const saved = await records.save_traits({
    opId: `${job.opId}:save`,
    specimenId: job.specimenId,
    traits: job.traits,
    provenance: proven,
    tie: false,
  });
  if (saved.status === "error") return mapDownstream(saved);
  await runs.finish_run({
    opId: `${job.opId}:fin`,
    runId: job.runId,
    outcome: job.outcome,
  });
  return ok({ saved: true as const });
}

export async function openCloudCase(job: ResolveJob) {
  const first = job.candidates[0];
  const second = job.candidates[1];
  if (first === undefined || second === undefined) {
    return refuse("the tie has no candidates");
  }
  const sections = await fetchSections(job, first, second);
  if (sections.status === "error") return sections;
  const call = await reasonerCall(job, first, second, sections.value);
  if (call.status === "error") return call;
  return ok({
    first,
    second,
    parsed: call.value.parsed,
    provenance: call.value.provenance,
  });
}

export async function refuseCloudAnswer(
  job: ResolveJob,
  provenance: ResolveProvenance,
  failure: string,
) {
  const runs = job.ctx.client(runsContract);
  const refused = await saveRefused(job, provenance);
  if (refused.status === "error") return refused;
  await runs.finish_run({
    opId: `${job.opId}:fin`,
    runId: job.runId,
    outcome: job.outcome,
  });
  return ok({ failure });
}

export type CloudCase = {
  first: ResolveCandidate;
  second: ResolveCandidate;
  parsed: ReasonedAnswer;
  provenance: ResolveProvenance;
};

export async function fetchPlate(
  job: ResolveJob,
  first: ResolveCandidate,
  second: ResolveCandidate,
) {
  const rules = job.ctx.client(rulesContract);
  const plate = await rules.compose_plate({
    traits: job.traits,
    aTaxonId: first.names.taxonId,
    bTaxonId: second.names.taxonId,
  });
  if (plate.status === "error") return mapDownstream(plate);
  return ok({ differing: plate.value.differing });
}

export async function closeReasoner(
  job: ResolveJob,
  opened: CloudCase,
): Promise<Result<Out<"resolve_tie">>> {
  const rules = job.ctx.client(rulesContract);
  const runs = job.ctx.client(runsContract);
  const check = await rules.verify_citation({
    citations: opened.parsed.citations,
    claim: opened.parsed.verdict,
  });
  if (check.status === "error") return mapDownstream(check);
  if (!check.value.ok) {
    const failure = check.value.failures[0] ?? "no reason given";
    const refused = await refuseCloudAnswer(job, opened.provenance, failure);
    if (refused.status === "error") return refused;
    return ok({
      verdict: `The cloud answer was refused: ${failure}.`,
      citations: [],
      plate: [],
      queued: false,
      provenance: opened.provenance,
    });
  }
  const plate = await fetchPlate(job, opened.first, opened.second);
  if (plate.status === "error") return plate;
  const saved = await saveTraitResolution(job, opened.provenance, opened.parsed.decided);
  if (saved.status === "error") return saved;
  await runs.finish_run({
    opId: `${job.opId}:fin`,
    runId: job.runId,
    outcome: job.outcome,
  });
  return ok({
    verdict: opened.parsed.verdict,
    citations: opened.parsed.citations,
    plate: plate.value.differing,
    queued: false,
    provenance: opened.provenance,
  });
}

export async function saveTraitResolution(
  job: ResolveJob,
  provenance: ResolveProvenance,
  decided: boolean,
) {
  const records = job.ctx.client(recordsContract);
  const saved = await records.save_traits({
    opId: `${job.opId}:save`,
    specimenId: job.specimenId,
    traits: job.traits,
    provenance,
    tie: !decided,
  });
  if (saved.status === "error") return mapDownstream(saved);
  return ok({ saved: true as const });
}

export async function queueTie(
  job: ResolveJob,
  choice: { reason: string; state: string; queued: boolean },
) {
  const proven = job.provenance ?? fallbackProvenance();
  const kept = await saveRefused(job, proven);
  if (kept.status === "error") return kept;
  const runs = job.ctx.client(runsContract);
  await runs.finish_run({
    opId: `${job.opId}:fin`,
    runId: job.runId,
    outcome: job.outcome,
  });
  if (choice.reason === "cap_reached") {
    return ok({
      verdict:
        "Daily cap reached: confirm at the rank the traits support " +
        "or raise the cap in the settings.",
      citations: [],
      plate: [],
      queued: false,
      provenance: proven,
    });
  }
  return ok({
    verdict: `${choice.state}: this tie is queued until the cloud is reachable.`,
    citations: [],
    plate: [],
    queued: true,
    provenance: proven,
  });
}

export async function keepSensitive(job: ResolveJob) {
  const proven = job.provenance ?? fallbackProvenance();
  const kept = await saveRefused(job, proven);
  if (kept.status === "error") return kept;
  const runs = job.ctx.client(runsContract);
  await runs.finish_run({
    opId: `${job.opId}:fin`,
    runId: job.runId,
    outcome: job.outcome,
  });
  return ok({
    verdict:
      "This specimen is sensitive, so the cloud is never asked. " +
      "Confirm it at the rank the traits support.",
    citations: [],
    plate: [],
    queued: false,
    provenance: proven,
  });
}
