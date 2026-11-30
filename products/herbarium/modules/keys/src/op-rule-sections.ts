import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import type { In, Out } from "./types.js";
import { missing } from "./common.js";

export async function ruleSections(
  ctx: ModuleContext,
  input: In<"rule_sections">,
): Promise<Result<Out<"rule_sections">>> {
  const found = await ctx.db.select("taxon", { id: input.taxonId });
  if (found.status !== "ok") throw new Error("keys.db: select taxon failed");
  const row = found.value[0];
  if (row === undefined) return missing("taxon");
  const rules = await ctx.db.select("key_rule", { taxon_id: row["id"] });
  if (rules.status !== "ok") throw new Error("keys.db: select key_rule failed");
  const traits: { trait: string; value: string; unit?: string }[] = [];
  const cites: { packId: string; section: string; quote: string }[] = [];
  for (const rule of rules.value.slice(0, 50)) {
    const unit = String(rule["unit"] ?? "");
    traits.push(
      unit === ""
        ? { trait: String(rule["trait"]), value: String(rule["value"]) }
        : { trait: String(rule["trait"]), value: String(rule["value"]), unit },
    );
    cites.push({
      packId: String(rule["pack_id"]),
      section: String(rule["section"]),
      quote: String(rule["quote"]),
    });
  }
  return ok({ traits, cites });
}
