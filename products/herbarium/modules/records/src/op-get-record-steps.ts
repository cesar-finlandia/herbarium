import type { Out } from "./types.js";

type Body = Out<"get_record">["detail"]["body"];
type Organ = Body["photos"][number]["meta"]["organ"];
type RecordEvent = Out<"get_record">["events"][number];

export function recordPhotos(rows: Record<string, unknown>[]): Body["photos"] {
  return rows.map((photo) => ({
    id: String(photo["id"]),
    ref: String(photo["ref"]),
    meta: {
      organ: String(photo["organ"]) as Organ,
      size: { width: Number(photo["width"]), height: Number(photo["height"]) },
    },
  }));
}

export function recordTraits(rows: Record<string, unknown>[]): Body["traits"] {
  return rows.slice(0, 50).map((trait) => ({
    trait: String(trait["trait"]),
    value: String(trait["value"]),
    ...(String(trait["unit"] ?? "") === "" ? {} : { unit: String(trait["unit"]) }),
  }));
}

export function recordLineage(specimen: Record<string, unknown>): string[] {
  if (specimen["state"] !== "confirmed") return [];
  const family = String(specimen["family"] ?? "");
  const rank = String(specimen["rank"] ?? "");
  if (rank === "species") {
    return [family, String(specimen["name"] ?? "").split(" ")[0] ?? ""];
  }
  if (rank === "genus" || rank === "family") return [family];
  return [];
}

type TraitGroup = { at: string; lane: string; model: string; count: number; cost: number };

export function groupTraits(traits: Record<string, unknown>[]): TraitGroup[] {
  const groups = new Map<string, TraitGroup>();
  for (const trait of traits) {
    const at = String(trait["at"]);
    const lane = String(trait["lane"]);
    const model = String(trait["model"]);
    const group = groups.get(`${at}|${lane}|${model}`) ?? { at, lane, model, count: 0, cost: 0 };
    group.count += 1;
    group.cost += Number(trait["cost_micros"]);
    groups.set(`${at}|${lane}|${model}`, group);
  }
  return [...groups.values()];
}

export function agentEvent(specimenId: string, group: TraitGroup): RecordEvent {
  const device = group.lane === "in_cloud" ? "cloud" : "device";
  return {
    id: `agent-${specimenId}-${group.at}`,
    who: { kind: "agent", actor: `${group.model} (${group.lane})`, at: group.at },
    what: {
      text: `Read ${group.count} traits on the ${device}; cost ${group.cost} micro-units.`,
      specimenId,
    },
  };
}

export function confirmationEvent(
  specimenId: string,
  confirmation: Record<string, unknown>,
): RecordEvent {
  const at = String(confirmation["at"]);
  return {
    id: `confirmation-${specimenId}-${at}`,
    who: { kind: "confirmation", actor: "botanist", at },
    what: {
      text: `Confirmed ${String(confirmation["name"])} at ${String(confirmation["rank"])}.`,
      specimenId,
    },
  };
}

export function recordEvents(
  specimenId: string,
  traits: Record<string, unknown>[],
  confirmations: Record<string, unknown>[],
): Out<"get_record">["events"] {
  const dated: { at: string; event: RecordEvent }[] = groupTraits(traits).map((group) => ({
    at: group.at,
    event: agentEvent(specimenId, group),
  }));
  for (const confirmation of confirmations) {
    const event = confirmationEvent(specimenId, confirmation);
    dated.push({ at: String(confirmation["at"]), event });
  }
  dated.sort((a, b) => (a.at < b.at ? -1 : 1));
  return dated.map((entry) => entry.event);
}
