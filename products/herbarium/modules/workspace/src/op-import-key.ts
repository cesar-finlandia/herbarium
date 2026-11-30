import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { isErr, ok } from "@fp/kernel";
import { contract as keysContract } from "../../keys/contract/index.js";
import { mapDownstream } from "./common.js";
import type { In, Out } from "./types.js";

export async function importKey(
  ctx: ModuleContext,
  input: In<"import_key">,
): Promise<Result<Out<"import_key">>> {
  const imported = await ctx.client(keysContract).import_key({
    opId: input.opId,
    title: input.title,
    region: input.region,
    licence: input.licence,
    attribution: input.attribution,
    content: input.content,
  });
  if (isErr(imported)) return mapDownstream(imported);
  return ok({
    packId: imported.value.packId,
    taxa: imported.value.taxa,
    problems: imported.value.problems,
  });
}
