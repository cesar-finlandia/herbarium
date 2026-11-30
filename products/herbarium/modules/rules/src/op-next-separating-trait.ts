import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { effectiveRules, loadKeyIndex } from "./key-index.js";
import { normalise } from "./matching.js";
import type { In, Out } from "./types.js";

type Rule = { trait: string; value: string };

function valueSet(rules: Rule[], trait: string): string {
  const values = rules.filter((rule) => rule.trait === trait).map((rule) => normalise(rule.value));
  return [...new Set(values)].sort().join("|");
}

export async function nextSeparatingTrait(
  ctx: ModuleContext,
  input: In<"next_separating_trait">,
): Promise<Result<Out<"next_separating_trait">>> {
  const distinct = [...new Set(input.candidateIds)];
  if (distinct.length < 2) return { status: "ok", value: {} };
  const loaded = await loadKeyIndex(ctx, []);
  if (loaded.status === "error") return loaded;
  const ids = distinct.filter((id) => loaded.value.taxa.has(id));
  if (ids.length < 2) return { status: "ok", value: {} };
  const entries = ids.map((id) => ({ id, rules: effectiveRules(loaded.value, id) }));
  const names = entries.flatMap((entry) => entry.rules.map((rule) => rule.trait));
  const traits = [...new Set(names)].sort();
  let best: string | undefined;
  let bestScore = 1;
  for (const trait of traits) {
    const score = new Set(entries.map((entry) => valueSet(entry.rules, trait))).size;
    if (score > bestScore) {
      bestScore = score;
      best = trait;
    }
  }
  if (best === undefined) return { status: "ok", value: {} };
  const trait = best as string;
  const holder = entries.find((entry) => entry.rules.some((rule) => rule.trait === trait));
  const section = holder?.rules.find((rule) => rule.trait === trait)?.section;
  return { status: "ok", value: section === undefined ? { trait } : { trait, section } };
}
