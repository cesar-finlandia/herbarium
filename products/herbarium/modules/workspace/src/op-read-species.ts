import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { isErr, ok } from "@fp/kernel";
import { contract as keysContract } from "../../keys/contract/index.js";
import { mapDownstream } from "./common.js";
import type { In, Out } from "./types.js";

export async function readSpecies(
  ctx: ModuleContext,
  input: In<"read_species">,
): Promise<Result<Out<"read_species">>> {
  const keys = ctx.client(keysContract);
  const page = await keys.get_species({ taxonId: input.taxonId });
  if (isErr(page)) return mapDownstream(page);
  const photos = await keys.reference_photos({ taxonId: input.taxonId, limit: 8 });
  if (isErr(photos)) return mapDownstream(photos);
  const drawing = await keys.trait_diagram_data({ taxonId: input.taxonId });
  if (isErr(drawing)) return mapDownstream(drawing);
  return ok({ page: page.value.page, photos: photos.value.photos, drawing: drawing.value.drawing });
}
