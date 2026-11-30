import type { KeyIndex } from "./key-index.js";
import { effectiveRules } from "./key-index.js";
import { fitOf, normalise } from "./matching.js";

type TaxonEntry = NonNullable<ReturnType<KeyIndex["taxa"]["get"]>>;
type Fit = { agree: number; total: number; unseen: string[] };
type FullFit = Fit & { contradicted: string[] };
type Candidate = {
  names: { taxonId: string; name: string; authority: string };
  meta: { family: string; commonName?: string };
  fit: Fit;
};
type Admission = {
  rank?: "species" | "genus" | "family";
  taxonId?: string;
  candidates: Candidate[];
  tie: boolean;
  separatingTrait?: string;
};

function toCandidate(index: KeyIndex, id: string, fit: Fit): Candidate {
  const entry = index.taxa.get(id) as TaxonEntry;
  const authority = entry.authority === "" ? "no authority stated" : entry.authority;
  const meta =
    entry.commonName === ""
      ? { family: entry.family }
      : { family: entry.family, commonName: entry.commonName };
  return {
    names: { taxonId: id, name: entry.name, authority },
    meta,
    fit: { agree: fit.agree, total: fit.total, unseen: fit.unseen },
  };
}

function separatingTrait(index: KeyIndex, ids: string[]): string | undefined {
  const maps = ids.map((id) => {
    const byTrait = new Map<string, Set<string>>();
    for (const rule of effectiveRules(index, id)) {
      const values = byTrait.get(rule.trait) ?? new Set<string>();
      values.add(normalise(rule.value));
      byTrait.set(rule.trait, values);
    }
    const joined = [...byTrait].map(
      ([trait, values]) => [trait, [...values].sort().join(" or ")] as const,
    );
    return new Map(joined);
  });
  const names = [...new Set(maps.flatMap((map) => [...map.keys()]))].sort();
  return names.find((trait) => new Set(maps.map((map) => map.get(trait) ?? "")).size > 1);
}

function byScore(a: { fit: FullFit; name: string }, b: { fit: FullFit; name: string }): number {
  if (b.fit.agree !== a.fit.agree) return b.fit.agree - a.fit.agree;
  return a.name < b.name ? -1 : 1;
}

function byNet(a: { fit: FullFit; name: string }, b: { fit: FullFit; name: string }): number {
  const netA = a.fit.agree - a.fit.contradicted.length;
  const netB = b.fit.agree - b.fit.contradicted.length;
  if (netB !== netA) return netB - netA;
  return a.name < b.name ? -1 : 1;
}

type Scored = { id: string; fit: FullFit; name: string };
type SpecimenTrait = { trait: string; value: string; unit?: string };

function scoredFits(index: KeyIndex, traits: SpecimenTrait[]): Scored[] {
  const fits = new Map<string, FullFit>();
  for (const taxon of index.taxa.values()) {
    if (taxon.rank !== "species") continue;
    fits.set(taxon.id, fitOf(traits, effectiveRules(index, taxon.id)));
  }
  return [...fits].map(([id, fit]) => ({
    id,
    fit,
    name: (index.taxa.get(id) as TaxonEntry).name,
  }));
}

function nearestOf(index: KeyIndex, scored: Scored[]): Candidate[] {
  const nearest = scored.sort(byNet).slice(0, 3);
  return nearest.map((entry) => toCandidate(index, entry.id, entry.fit));
}

export function admit(index: KeyIndex, traits: SpecimenTrait[], gapMin: number): Admission {
  if (traits.length === 0) return { candidates: [], tie: false };
  const scored = scoredFits(index, traits);
  const candidates = scored
    .filter((entry) => entry.fit.contradicted.length === 0 && entry.fit.agree >= 1)
    .sort(byScore);
  if (candidates.length === 0) return { candidates: nearestOf(index, scored), tie: false };
  return groupResult(index, candidates, gapMin);
}

function groupResult(index: KeyIndex, candidates: Scored[], gapMin: number): Admission {
  const top = candidates[0] as Scored;
  const group = candidates.filter((entry) => top.fit.agree - entry.fit.agree < gapMin);
  if (group.length === 1) {
    const only = group.map((entry) => toCandidate(index, entry.id, entry.fit));
    return { rank: "species", taxonId: top.id, candidates: only, tie: false };
  }
  const ids = group.map((entry) => entry.id);
  const members = group.slice(0, 5).map((entry) => toCandidate(index, entry.id, entry.fit));
  const split = separatingTrait(index, ids);
  const base = {
    candidates: members,
    tie: true,
    ...(split === undefined ? {} : { separatingTrait: split }),
  };
  const parents = ids.map((id) => (index.taxa.get(id) as TaxonEntry).parentId);
  if (new Set(parents).size === 1) return { rank: "genus", taxonId: parents[0] as string, ...base };
  const families = ids.map((id) => (index.taxa.get(id) as TaxonEntry).family);
  if (new Set(families).size === 1) {
    const family = [...index.taxa.values()].find(
      (taxon) => taxon.rank === "family" && taxon.name === families[0],
    );
    return { rank: "family", ...(family === undefined ? {} : { taxonId: family.id }), ...base };
  }
  return base;
}
