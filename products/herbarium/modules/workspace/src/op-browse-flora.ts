import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { isErr, ok } from "@fp/kernel";
import { contract as keysContract } from "../../keys/contract/index.js";
import { mapDownstream } from "./common.js";
import type { In, Out } from "./types.js";

export async function browseFlora(
  ctx: ModuleContext,
  input: In<"browse_flora">,
): Promise<Result<Out<"browse_flora">>> {
  const keys = ctx.client(keysContract);
  if (input.query !== undefined && input.query.trim() !== "") {
    const search: { query: string; packId?: string; limit: number } = {
      query: input.query,
      limit: 50,
    };
    if (input.packId !== undefined) search.packId = input.packId;
    const found = await keys.search_taxa(search);
    if (isErr(found)) return mapDownstream(found);
    return ok({ taxa: found.value.items });
  }
  const walk: { packId?: string; parentId?: string; limit: number } = {
    limit: 50,
  };
  if (input.packId !== undefined) walk.packId = input.packId;
  if (input.parentId !== undefined) walk.parentId = input.parentId;
  const walked = await keys.browse_tree(walk);
  if (isErr(walked)) return mapDownstream(walked);
  return ok({ taxa: walked.value.items });
}
