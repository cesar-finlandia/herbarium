import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { isErr, ok } from "@fp/kernel";
import { contract as keysContract } from "../../keys/contract/index.js";
import { contract as runsContract } from "../../runs/contract/index.js";
import { mapDownstream } from "./common.js";
import type { In, Out } from "./types.js";

type Check = Out<"field_readiness">["checks"][number];

function modelCheck(onDevice: string): Check {
  if (onDevice === "available") {
    return { item: "model", ready: true, detail: "The on-device model is ready." };
  }
  if (onDevice === "downloading") {
    return { item: "model", ready: false, detail: "The on-device model is still downloading." };
  }
  if (onDevice === "downloadable") {
    return { item: "model", ready: false, detail: "The on-device model is not downloaded yet." };
  }
  return { item: "model", ready: false, detail: "This browser cannot run an on-device model." };
}

function syncCheck(online: boolean, pending: number | undefined): Check {
  const detail = !online
    ? "New records stay on this device until you are back online."
    : pending === undefined
      ? "No sync has run yet. Press Sync now."
      : pending === 0
        ? "No record is waiting to sync."
        : pending === 1
          ? "1 record is waiting to sync."
          : `${pending} records are waiting to sync.`;
  return { item: "sync", ready: online && pending === 0, detail };
}

export async function fieldReadiness(
  ctx: ModuleContext,
  input: In<"field_readiness">,
): Promise<Result<Out<"field_readiness">>> {
  const probe = await ctx.client(runsContract).probe_capabilities({ browser: input.browser });
  if (isErr(probe)) return mapDownstream(probe);
  const packs = await ctx.client(keysContract).list_packs({ limit: 50 });
  if (isErr(packs)) return mapDownstream(packs);
  const shell: Check =
    input.browser === "ready"
      ? { item: "shell", ready: true, detail: "The app opens with no signal." }
      : { item: "shell", ready: false, detail: "The app is not saved for offline use yet." };
  const model = modelCheck(probe.value.onDevice);
  const stocked: Check =
    packs.value.items.length > 1
      ? {
          item: "packs",
          ready: true,
          detail: `${packs.value.items.length} key packs are on this device.`,
        }
      : packs.value.items.length === 1
        ? { item: "packs", ready: true, detail: "1 key pack is on this device." }
        : { item: "packs", ready: false, detail: "No key pack is on this device yet." };
  const sync = syncCheck(probe.value.cloud === true, input.pending);
  const checks = [shell, model, stocked, sync];
  return ok({ checks, ready: checks.every((check) => check.ready) });
}
