import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { isErr } from "@fp/kernel";
import { contract as runsContract } from "../../runs/contract/index.js";
import { contract as settingsContract } from "../../settings/contract/index.js";
import { chooseMode, laneState } from "./lane-steps.js";
import { mapDownstream } from "./common.js";

export type LaneChoice = {
  lane?: "on_device" | "in_cloud";
  reason: string;
  queued: boolean;
  state: string;
  mode:
    | "prefer_on_device"
    | "only_on_device"
    | "prefer_in_cloud"
    | "only_in_cloud";
  capLimit: number;
};

export async function chooseLane(
  ctx: ModuleContext,
  args: { tie: boolean; sensitive: boolean },
): Promise<Result<LaneChoice>> {
  const settings = ctx.client(settingsContract);
  const runs = ctx.client(runsContract);
  const view = await settings.get_settings({});
  if (isErr(view)) return mapDownstream(view);
  const flags = await settings.operator_flags({});
  if (isErr(flags)) return mapDownstream(flags);
  const probe = await runs.probe_capabilities({ browser: "web" });
  if (isErr(probe)) return mapDownstream(probe);
  const mode = chooseMode(
    view.value.settings.lanes.forestMode,
    view.value.settings.lanes.defaultLane,
  );
  const cap = await runs.cap_check({
    lane: "in_cloud",
    dailyCap: view.value.settings.limits.dailyCloudCap,
  });
  if (isErr(cap)) return mapDownstream(cap);
  const decision = await runs.lane_decision({
    mode,
    tie: args.tie,
    sensitive: args.sensitive,
    online: probe.value.cloud && !flags.value.pauseCloud,
    capReached: !cap.value.allowed,
  });
  if (isErr(decision)) return mapDownstream(decision);
  const out: LaneChoice = {
    reason: decision.value.reason,
    queued: decision.value.queued,
    state: laneState(flags.value.pauseCloud, decision.value.reason),
    mode,
    capLimit: view.value.settings.limits.dailyCloudCap,
  };
  if (decision.value.lane !== undefined) out.lane = decision.value.lane;
  return { status: "ok", value: out };
}
