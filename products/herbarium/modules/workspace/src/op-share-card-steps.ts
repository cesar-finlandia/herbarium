import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { isErr, ok } from "@fp/kernel";
import { contract as keysContract } from "../../keys/contract/index.js";
import { contract as recordsContract } from "../../records/contract/index.js";
import { contract as rulesContract } from "../../rules/contract/index.js";
import { mapDownstream, refuse } from "./common.js";
import type { Out } from "./types.js";

type Detail = Out<"read_record">["detail"];
type Activity = Out<"read_record">["activity"];
export interface CardDraft {
  title: string;
  lines: string[];
  credits: string[];
}

function laneOf(events: Activity): string {
  const agents = events.filter((event) => event.who.kind === "agent");
  const last = agents[agents.length - 1];
  if (last !== undefined && last.what.text.includes("in_cloud")) return "in_cloud";
  return "on_device";
}

async function creditsOf(ctx: ModuleContext, taxonId: string): Promise<Result<string[]>> {
  const species = await ctx.client(keysContract).get_species({ taxonId });
  if (isErr(species)) return mapDownstream(species);
  return ok(species.value.page.credits);
}

export async function recordCard(
  ctx: ModuleContext,
  detail: Detail,
  events: Activity,
): Promise<Result<CardDraft>> {
  const identity = detail.head.status.identity;
  const title = identity.name ?? "Unconfirmed record";
  const lines = [
    `rank: ${identity.rank ?? "unranked"}`,
    `lane: ${laneOf(events)}`,
    ...detail.body.traits.map((trait) => `${trait.trait}: ${trait.value}`),
  ];
  const credits: string[] = [];
  if (detail.head.status.flags.state === "confirmed" && identity.name !== undefined) {
    const found = await ctx.client(keysContract).search_taxa({ query: identity.name });
    if (isErr(found)) return mapDownstream(found);
    const first = found.value.items[0];
    if (first !== undefined) {
      const page = await creditsOf(ctx, first.id);
      if (isErr(page)) return page;
      credits.push(...page.value);
    }
  }
  lines.push(...credits, "Identified with an on-device first workflow.");
  return ok({ title, lines, credits });
}

export async function plateCard(
  ctx: ModuleContext,
  detail: Detail,
): Promise<Result<CardDraft>> {
  const rules = ctx.client(rulesContract);
  const admitted = await rules.admit_rank({ traits: detail.body.traits });
  if (isErr(admitted)) return mapDownstream(admitted);
  const [first, second] = admitted.value.candidates;
  if (first === undefined || second === undefined) {
    return refuse("a plate needs two candidates");
  }
  const plate = await rules.compose_plate({
    traits: detail.body.traits,
    aTaxonId: first.names.taxonId,
    bTaxonId: second.names.taxonId,
  });
  if (isErr(plate)) return mapDownstream(plate);
  const lines = plate.value.differing.map(
    (row) => `${row.trait}: ${row.values.a} / ${row.values.b}`,
  );
  const credits: string[] = [];
  for (const candidate of [first, second]) {
    const page = await creditsOf(ctx, candidate.names.taxonId);
    if (isErr(page)) return page;
    credits.push(...page.value);
  }
  return ok({ title: "Comparison plate", lines: [...lines, ...credits], credits });
}

export async function dayCard(
  ctx: ModuleContext,
  detail: Detail,
): Promise<Result<CardDraft>> {
  const records = ctx.client(recordsContract);
  const dayLogId = detail.head.ref.dayLogId;
  const logs = await records.list_day_logs({ limit: 100 });
  if (isErr(logs)) return mapDownstream(logs);
  const log = logs.value.items.find((item) => item.id === dayLogId);
  if (log === undefined) return refuse("the day-log of the record is gone");
  const counts = await records.record_counts({ dayLogId });
  if (isErr(counts)) return mapDownstream(counts);
  const listed = await records.list_records({ dayLogId, limit: 100 });
  if (isErr(listed)) return mapDownstream(listed);
  const names = listed.value.items
    .filter((item) => item.status.flags.state === "confirmed")
    .map((item) => item.status.identity.name ?? "Unconfirmed record");
  return ok({
    title: log.label.name,
    lines: [
      `records: ${counts.value.records}`,
      `species: ${counts.value.species}`,
      `ties resolved: ${counts.value.tiesResolved}`,
      ...names,
    ],
    credits: [],
  });
}
