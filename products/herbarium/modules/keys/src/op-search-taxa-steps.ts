import type { ModuleContext } from "@fp/contract";

type Row = Record<string, unknown>;
type Scored = { row: Row; score: number };

export async function selectAllTaxa(
  ctx: ModuleContext,
  packId: string | undefined,
): Promise<Row[]> {
  const scope = packId === undefined ? {} : { pack_id: packId };
  const taxa = await ctx.db.select("taxon", scope);
  if (taxa.status !== "ok") throw new Error("keys.db: select taxon failed");
  return taxa.value;
}

export async function selectPhotoCounts(ctx: ModuleContext): Promise<Map<string, number>> {
  const photos = await ctx.db.select("reference_photo", {});
  if (photos.status !== "ok") throw new Error("keys.db: select reference_photo failed");
  const counts = new Map<string, number>();
  for (const photo of photos.value) {
    const taxon = String(photo["taxon_id"]);
    counts.set(taxon, (counts.get(taxon) ?? 0) + 1);
  }
  return counts;
}

function entryOf(row: Row): { row: Row; name: string; common: string } {
  return {
    row,
    name: String(row["name"] ?? "").toLowerCase(),
    common: String(row["common_name"] ?? "").toLowerCase(),
  };
}

function rankOf(entry: { name: string; common: string }, q: string): number {
  if (entry.name === q || entry.common === q) return 0;
  if (entry.name.startsWith(q) || entry.common.startsWith(q)) return 1;
  return 2;
}

export function scoreTaxa(rows: Row[], rank: string | undefined, q: string): Scored[] {
  return rows
    .filter((row) => rank === undefined || row["rank"] === rank)
    .map(entryOf)
    .filter((entry) => entry.name.includes(q) || entry.common.includes(q))
    .map((entry) => ({ row: entry.row, score: rankOf(entry, q) }))
    .sort((a, b) =>
      a.score !== b.score
        ? a.score - b.score
        : String(a.row["name"]) < String(b.row["name"])
          ? -1
          : 1,
    );
}
