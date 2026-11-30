import { effectiveRules } from "./key-index.js";
import type { KeyIndex } from "./key-index.js";
import { normalise } from "./matching.js";

type Entry = KeyIndex["rules"] extends Map<string, (infer R)[]> ? R : never;

type DifferingRow = {
  trait: string;
  values: { a: string; b: string };
  section: string;
};

function valuesOf(rules: Entry[], trait: string): string {
  const values = rules.filter((rule) => rule.trait === trait).map((rule) => normalise(rule.value));
  return [...new Set(values)].sort().join(" or ");
}

export function differingRows(index: KeyIndex, a: string, b: string): DifferingRow[] {
  const rulesA = effectiveRules(index, a) as Entry[];
  const rulesB = effectiveRules(index, b) as Entry[];
  const rows: DifferingRow[] = [];
  const traits = [...new Set([...rulesA, ...rulesB].map((rule) => rule.trait))].sort();
  for (const trait of traits) {
    const va = valuesOf(rulesA, trait);
    const vb = valuesOf(rulesB, trait);
    if (va === vb) continue;
    const own = rulesA.find((rule) => rule.trait === trait);
    const first = own ?? (rulesB.find((rule) => rule.trait === trait) as Entry);
    rows.push({ trait, values: { a: va, b: vb }, section: first.section });
  }
  return rows;
}
