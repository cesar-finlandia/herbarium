export function normalise(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, " ");
}

export function valueMatches(
  specimen: { value: string; unit?: string },
  rule: { value: string; unit: string },
): boolean {
  const range = rule.value.match(/^\d+(\.\d+)?-\d+(\.\d+)?$/);
  if (range) {
    const n = Number(specimen.value.trim());
    if (!Number.isFinite(n)) return false;
    const [lo, hi] = rule.value.split("-").map(Number);
    if (n < (lo as number) || n > (hi as number)) return false;
    const su = normalise(specimen.unit ?? "");
    const ru = normalise(rule.unit);
    return su === "" || ru === "" || su === ru;
  }
  return normalise(specimen.value) === normalise(rule.value);
}

type SpecimenTrait = { trait: string; value: string; unit?: string };
type KeyRule = { trait: string; value: string; unit: string };
type Fit = { agree: number; total: number; unseen: string[]; contradicted: string[] };

export function fitOf(traits: SpecimenTrait[], rules: KeyRule[]): Fit {
  const byTrait = new Map<string, { value: string; unit: string }[]>();
  for (const rule of rules) {
    const list = byTrait.get(rule.trait) ?? [];
    list.push({ value: rule.value, unit: rule.unit });
    byTrait.set(rule.trait, list);
  }
  const seen = new Set<string>();
  let agree = 0;
  const contradicted: string[] = [];
  for (const specimen of traits) {
    if (seen.has(specimen.trait)) continue;
    seen.add(specimen.trait);
    const group = byTrait.get(specimen.trait);
    if (!group) continue;
    if (group.some((rule) => valueMatches(specimen, rule))) agree += 1;
    else contradicted.push(specimen.trait);
  }
  const unseen = [...byTrait.keys()].filter((name) => !seen.has(name)).sort();
  return { agree, total: byTrait.size, unseen, contradicted: contradicted.sort() };
}
