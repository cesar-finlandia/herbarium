import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { isErr, ok } from "@fp/kernel";
import { contract as settingsContract } from "../../settings/contract/index.js";
import { mapDownstream } from "./common.js";
import type { In, Out } from "./types.js";

export async function manageAccount(
  ctx: ModuleContext,
  input: In<"manage_account">,
): Promise<Result<Out<"manage_account">>> {
  const settings = ctx.client(settingsContract);
  if (input.dailyCloudCap !== undefined) {
    const cap = await settings.set_caps({
      opId: `${input.opId}:cap`,
      dailyCloudCap: input.dailyCloudCap,
    });
    if (isErr(cap)) return mapDownstream(cap);
  }
  if (input.defaultLane !== undefined || input.forestMode !== undefined) {
    const change: {
      opId: string;
      defaultLane?: In<"manage_account">["defaultLane"];
      forestMode?: boolean;
    } = { opId: `${input.opId}:set` };
    if (input.defaultLane !== undefined) change.defaultLane = input.defaultLane;
    if (input.forestMode !== undefined) change.forestMode = input.forestMode;
    const saved = await settings.set_settings(change);
    if (isErr(saved)) return mapDownstream(saved);
  }
  const current = await settings.get_settings({});
  if (isErr(current)) return mapDownstream(current);
  return ok({ settings: current.value.settings });
}
