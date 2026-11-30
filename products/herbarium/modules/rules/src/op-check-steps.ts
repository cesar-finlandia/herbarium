import { effectiveRules } from "./key-index.js";
import type { KeyIndex } from "./key-index.js";
import type { admit } from "./admit.js";
import { SENTENCES } from "./sentences.js";
import type { In, Out } from "./types.js";

type Admitted = ReturnType<typeof admit>;
type CheckIssue = Out<"check">["issues"][number];

export function gapMinOf(raw: unknown): number {
  if (typeof raw === "number" && Number.isInteger(raw) && raw >= 1) return raw;
  return 1;
}

export function scopeOf(index: KeyIndex, admitted: Admitted): string[] {
  if (admitted.taxonId === undefined) return [];
  const species = [...index.taxa.values()].filter((taxon) => taxon.rank === "species");
  if (admitted.rank === "species") {
    const parent = index.taxa.get(admitted.taxonId);
    const genus = parent === undefined ? "" : parent.parentId;
    return species.filter((taxon) => taxon.parentId === genus).map((taxon) => taxon.id);
  }
  if (admitted.rank === "genus") {
    return species.filter((taxon) => taxon.parentId === admitted.taxonId).map((taxon) => taxon.id);
  }
  if (admitted.rank === "family") {
    const holder = index.taxa.get(admitted.taxonId);
    const name = holder === undefined ? undefined : holder.name;
    return species.filter((taxon) => taxon.family === name).map((taxon) => taxon.id);
  }
  return [];
}

export function requiredIssue(
  index: KeyIndex,
  scope: string[],
  input: In<"check">,
  tag: string,
): CheckIssue | undefined {
  if (scope.length === 0) return undefined;
  const have = new Set(input.traits.map((trait) => trait.trait));
  const sets = scope.map((id) => new Set(effectiveRules(index, id).map((rule) => rule.trait)));
  const first = sets[0] ?? new Set<string>();
  const shared = [...first].filter((trait) => sets.every((set) => set.has(trait)));
  const required = shared.sort().slice(0, 8);
  const missing = required.filter((trait) => !have.has(trait));
  if (missing.length === 0) return undefined;
  const severity = required.every((trait) => !have.has(trait)) ? "error" : "warning";
  return {
    id: `required_traits:${tag}`,
    what: { rule: "required_traits", severity, message: SENTENCES.required_traits },
    where: { specimenIds: input.specimenIds, fix: `Observe ${missing.join(", ")}` },
  };
}

export function admissionIssue(
  admitted: Admitted,
  specimenIds: string[],
  tag: string,
): CheckIssue | undefined {
  if (admitted.rank === "genus" || admitted.rank === "family") {
    return {
      id: `admits_one_key:${tag}`,
      what: { rule: "admits_one_key", severity: "warning", message: SENTENCES.admits_one_key },
      where: {
        specimenIds,
        ...(admitted.separatingTrait === undefined
          ? {}
          : { fix: `Observe ${admitted.separatingTrait}` }),
      },
    };
  }
  if (admitted.rank !== undefined) return undefined;
  if (admitted.candidates.length === 0) {
    return {
      id: `admits_one_key:${tag}`,
      what: { rule: "admits_one_key", severity: "error", message: SENTENCES.admits_one_key },
      where: { specimenIds, fix: "Check the traits against the key" },
    };
  }
  const first = admitted.candidates[0] as (typeof admitted.candidates)[number];
  return {
    id: `admits_one_key:${tag}`,
    what: { rule: "admits_one_key", severity: "error", message: SENTENCES.admits_one_key },
    where: { specimenIds, fix: `Nearest key: ${first.names.name}` },
  };
}
