import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { missing } from "./common.js";
import { differingRows } from "./diff.js";
import { effectiveRules, loadKeyIndex } from "./key-index.js";
import type { In, Out } from "./types.js";

export async function composePlate(
  ctx: ModuleContext,
  input: In<"compose_plate">,
): Promise<Result<Out<"compose_plate">>> {
  const loaded = await loadKeyIndex(ctx, []);
  if (loaded.status === "error") return loaded;
  if (!loaded.value.taxa.has(input.aTaxonId)) return missing("taxon");
  if (!loaded.value.taxa.has(input.bTaxonId)) return missing("taxon");
  const differing = differingRows(loaded.value, input.aTaxonId, input.bTaxonId);
  const order = [...new Set(input.traits.map((trait) => trait.trait))];
  const first = order.flatMap((trait) => differing.filter((row) => row.trait === trait));
  const rest = differing.filter((row) => !order.includes(row.trait));
  const rows = [...first, ...rest].slice(0, 50);
  const rulesA = effectiveRules(loaded.value, input.aTaxonId);
  const rulesB = effectiveRules(loaded.value, input.bTaxonId);
  const seen = new Set<string>();
  const citations: { packId: string; section: string; quote: string }[] = [];
  for (const row of rows) {
    const fromA = rulesA.find((entry) => entry.trait === row.trait);
    const fromB = rulesB.find((entry) => entry.trait === row.trait);
    const pair = [fromA, fromB];
    for (const rule of pair) {
      if (rule === undefined || seen.has(`${rule.packId}:${rule.section}`)) continue;
      seen.add(`${rule.packId}:${rule.section}`);
      citations.push({ packId: rule.packId, section: rule.section, quote: rule.quote });
    }
    if (citations.length >= 50) break;
  }
  return { status: "ok", value: { differing: rows, citations: citations.slice(0, 50) } };
}
