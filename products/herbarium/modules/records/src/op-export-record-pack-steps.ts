import { isErr, ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { contract as keysContract } from "../../keys/contract/index.js";
import { contract as placesContract } from "../../places/contract/index.js";

export function packPhotos(rows: Record<string, unknown>[]): Record<string, unknown>[] {
  return rows.map((photo) => ({
    ref: String(photo["ref"]), organ: String(photo["organ"]),
    width: Number(photo["width"]), height: Number(photo["height"]),
  }));
}

export function packTraits(rows: Record<string, unknown>[]): Record<string, unknown>[] {
  return rows.map((trait) => ({
    trait: String(trait["trait"]), value: String(trait["value"]),
    ...(String(trait["unit"] ?? "") === "" ? {} : { unit: String(trait["unit"]) }),
    lane: String(trait["lane"]), model: String(trait["model"]),
    costMicros: Number(trait["cost_micros"]),
  }));
}

export async function packRows(ctx: ModuleContext, id: string): Promise<Result<{
  photos: Record<string, unknown>[]; traits: Record<string, unknown>[];
  confirmation: Record<string, unknown> | undefined;
}>> {
  const photos = await ctx.db.select("photo", { specimen_id: id });
  if (photos.status !== "ok") throw new Error("records.db: select failed");
  const traits = await ctx.db.select("trait_record", { specimen_id: id });
  if (traits.status !== "ok") throw new Error("records.db: select failed");
  const confs = await ctx.db.select("confirmation", { specimen_id: id });
  if (confs.status !== "ok") throw new Error("records.db: select failed");
  const confirmation = confs.value[0] as Record<string, unknown> | undefined;
  return ok({ photos: photos.value, traits: traits.value, confirmation });
}

export async function packCell(
  ctx: ModuleContext,
  specimen: Record<string, unknown>,
): Promise<Result<string | null>> {
  const id = String(specimen["id"]);
  const cell = await ctx.client(placesContract).coarse_point({ specimenId: id });
  if (cell.status === "error") {
    if (cell.error.code === "places.not_found") {
      const stored = String(specimen["cell"] ?? "");
      return ok(stored === "" ? null : stored);
    }
    return cell;
  }
  return ok(cell.value.cell);
}

export async function packSpecimenEntry(
  ctx: ModuleContext,
  specimen: Record<string, unknown>,
): Promise<Result<Record<string, unknown>>> {
  const id = String(specimen["id"]);
  const rows = await packRows(ctx, id);
  if (isErr(rows)) return rows;
  const cell = await packCell(ctx, specimen);
  if (isErr(cell)) return cell;
  const lane = String(specimen["lane"] ?? "");
  const confirmation = rows.value.confirmation;
  return ok({
    id, state: String(specimen["state"]), sensitive: specimen["sensitive"] === true,
    name: String(specimen["name"] ?? ""), rank: String(specimen["rank"] ?? ""),
    ...(lane === "" ? {} : { lane }),
    ...(cell.value === null ? {} : { cell: cell.value }),
    photos: packPhotos(rows.value.photos), traits: packTraits(rows.value.traits),
    ...(confirmation === undefined ? {} : {
      confirmation: {
        name: String(confirmation["name"]), rank: String(confirmation["rank"]),
        at: String(confirmation["at"]),
      },
    }),
  });
}

export async function packAttributions(
  ctx: ModuleContext,
  taxa: string[],
): Promise<Result<string[]>> {
  const credits = new Set<string>();
  for (const taxonId of [...taxa].sort()) {
    const page = await ctx.client(keysContract).get_species({ taxonId });
    if (isErr(page)) {
      if (page.error.code === "keys.not_found") continue;
      return page;
    }
    for (const credit of page.value.page.credits) credits.add(credit);
  }
  return ok([...credits].sort());
}
