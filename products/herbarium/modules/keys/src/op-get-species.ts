import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import type { In, Out } from "./types.js";
import { missing } from "./common.js";
import {
  buildCredits,
  buildTraits,
  descriptionField,
  selectPackLicences,
  selectSiblings,
  selectTaxon,
  selectTaxonPhotos,
  selectTaxonRules,
  similarIds,
} from "./op-get-species-steps.js";
import { taxonHead } from "./taxon-head.js";

export async function getSpecies(
  ctx: ModuleContext,
  input: In<"get_species">,
): Promise<Result<Out<"get_species">>> {
  const row = await selectTaxon(ctx, input.taxonId);
  if (row === undefined) return missing("taxon");
  const own = String(row["id"]);
  const photos = await selectTaxonPhotos(ctx, own);
  const head = taxonHead(row, new Map([[own, photos.length]]));
  const traits = buildTraits(await selectTaxonRules(ctx, own));
  const siblings = await selectSiblings(ctx, String(row["pack_id"]), String(row["parent_id"]));
  const licences = await selectPackLicences(ctx, String(row["pack_id"]));
  return ok({
    page: {
      head,
      body: {
        traits,
        similar: similarIds(siblings, own),
        ...descriptionField(row),
      },
      credits: buildCredits(licences, photos),
    },
  });
}
