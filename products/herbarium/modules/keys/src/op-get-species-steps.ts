import type { ModuleContext } from "@fp/contract";

type Row = Record<string, unknown>;
type Trait = { trait: string; value: string; unit?: string };

async function selected(ctx: ModuleContext, entity: string, where: Row): Promise<Row[]> {
  const found = await ctx.db.select(entity, where);
  if (found.status !== "ok") throw new Error(`keys.db: select ${entity} failed`);
  return found.value;
}

export async function selectTaxon(
  ctx: ModuleContext,
  taxonId: string,
): Promise<Row | undefined> {
  return (await selected(ctx, "taxon", { id: taxonId }))[0];
}

export async function selectTaxonRules(ctx: ModuleContext, taxonId: string): Promise<Row[]> {
  return selected(ctx, "key_rule", { taxon_id: taxonId });
}

export async function selectTaxonPhotos(ctx: ModuleContext, taxonId: string): Promise<Row[]> {
  return selected(ctx, "reference_photo", { taxon_id: taxonId });
}

export async function selectSiblings(
  ctx: ModuleContext,
  packId: string,
  parentId: string,
): Promise<Row[]> {
  return selected(ctx, "taxon", { pack_id: packId, parent_id: parentId });
}

export async function selectPackLicences(ctx: ModuleContext, packId: string): Promise<Row[]> {
  return selected(ctx, "licence_record", { pack_id: packId });
}

export function buildTraits(rules: Row[]): Trait[] {
  const seen = new Set<string>();
  const traits: Trait[] = [];
  for (const rule of rules) {
    const key = `${String(rule["trait"])}\n${String(rule["value"])}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const unit = String(rule["unit"] ?? "");
    traits.push(
      unit === ""
        ? { trait: String(rule["trait"]), value: String(rule["value"]) }
        : { trait: String(rule["trait"]), value: String(rule["value"]), unit },
    );
    if (traits.length >= 50) break;
  }
  return traits;
}

export function similarIds(rows: Row[], selfId: string): string[] {
  const others = rows.filter((entry) => entry["id"] !== selfId);
  const byName = (a: Row, b: Row): number => {
    if (String(a["name"]) === String(b["name"])) return 0;
    return String(a["name"]) < String(b["name"]) ? -1 : 1;
  };
  return others
    .sort(byName)
    .slice(0, 5)
    .map((entry) => String(entry["id"]));
}

export function buildCredits(licences: Row[], photos: Row[]): string[] {
  const credits = new Set<string>();
  for (const record of licences) {
    credits.add(`${String(record["attribution"])} (${String(record["licence"])})`);
  }
  for (const photo of photos) {
    credits.add(`${String(photo["credit"])} (${String(photo["licence"])})`);
  }
  return [...credits].sort().slice(0, 50);
}

export function descriptionField(row: Row): { description?: string } {
  if (typeof row["description"] !== "string" || row["description"] === "") return {};
  return { description: row["description"] };
}
