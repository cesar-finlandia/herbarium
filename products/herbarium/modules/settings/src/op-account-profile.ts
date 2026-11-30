import { isErr, ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { contract as circleContract } from "../../circle/contract/index.js";
import { nowIso } from "./common.js";
import { getSetting, putSetting } from "./settings-store.js";
import type { In, Out } from "./types.js";

export async function accountProfile(
  ctx: ModuleContext,
  input: In<"account_profile">,
): Promise<Result<Out<"account_profile">>> {
  void input;
  const stored = await getSetting(ctx, "display_name");
  const principal = ctx.correlation.principalId;
  const named = principal === null || principal === undefined || principal === "";
  const displayName = stored ?? (named ? "account" : String(principal));
  let createdAt = await getSetting(ctx, "created_at");
  if (createdAt === null) {
    createdAt = nowIso();
    await putSetting(ctx, "created_at", createdAt);
  }
  const counted = await ctx.client(circleContract).circle_count({});
  if (isErr(counted)) return counted;
  return ok({ displayName, createdAt, circleCount: counted.value.circles });
}
