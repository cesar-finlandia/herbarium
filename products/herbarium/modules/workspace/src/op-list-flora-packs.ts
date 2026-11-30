import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { isErr, ok } from "@fp/kernel";
import { contract as keysContract } from "../../keys/contract/index.js";
import { mapDownstream } from "./common.js";
import type { In, Out } from "./types.js";

export async function listFloraPacks(
  ctx: ModuleContext,
  input: In<"list_flora_packs">,
): Promise<Result<Out<"list_flora_packs">>> {
  const packs = await ctx.client(keysContract).list_packs({ limit: 50 });
  if (isErr(packs)) return mapDownstream(packs);
  return ok({ packs: packs.value.items });
}
