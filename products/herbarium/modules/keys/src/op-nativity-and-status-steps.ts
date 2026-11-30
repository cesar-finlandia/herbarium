import type { ModuleContext } from "@fp/contract";

type Row = Record<string, unknown>;

export async function selectTaxonRow(
  ctx: ModuleContext,
  taxonId: string,
): Promise<Row | undefined> {
  const found = await ctx.db.select("taxon", { id: taxonId });
  if (found.status !== "ok") throw new Error("keys.db: select taxon failed");
  return found.value[0];
}

function text(row: Row, field: string): string {
  const value = row[field];
  return typeof value === "string" ? value : "";
}

export function resolveNativity(
  row: Row,
  region: string | undefined,
): { nativity?: string; status?: string; source?: string } {
  const nativity = text(row, "nativity");
  const regionOf = text(row, "nativity_region");
  const status = text(row, "status");
  const source = text(row, "status_source");
  const forHere = region === undefined || regionOf === "" || regionOf === region;
  const out: { nativity?: string; status?: string; source?: string } = {};
  if (nativity !== "" && forHere) out.nativity = nativity;
  if (status !== "") out.status = status;
  if ((out.nativity !== undefined || out.status !== undefined) && source !== "") {
    out.source = source;
  }
  return out;
}
