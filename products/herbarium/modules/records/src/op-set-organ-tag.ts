import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { missing } from "./common.js";
import type { In, Out } from "./types.js";

export async function setOrganTag(
  ctx: ModuleContext,
  input: In<"set_organ_tag">,
): Promise<Result<Out<"set_organ_tag">>> {
  const found = await ctx.db.select("photo", { id: input.photoId });
  if (found.status !== "ok") throw new Error("records.db: select photo failed");
  if (found.value[0] === undefined) return missing("photo");
  await ctx.db.update("photo", { id: input.photoId }, { organ: input.organ });
  return ok({ photoId: input.photoId, organ: input.organ });
}
