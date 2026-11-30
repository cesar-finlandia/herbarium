import type { ModuleContext } from "@fp/contract";
import { ok } from "@fp/kernel";
import type { Result } from "@fp/kernel";
import {
  cloudOnlyStep,
  forestStep,
  preferCloudStep,
  sensitiveStep,
  tieStep,
} from "./op-lane-decision-steps.js";
import type { In, Out } from "./types.js";

export async function laneDecision(
  ctx: ModuleContext,
  input: In<"lane_decision">,
): Promise<Result<Out<"lane_decision">>> {
  void ctx;
  const steps = [sensitiveStep, forestStep, cloudOnlyStep, preferCloudStep, tieStep];
  for (const step of steps) {
    const decided = step(input);
    if (decided !== null) return ok(decided);
  }
  return ok({ lane: "on_device", reason: "device_default", queued: false });
}
