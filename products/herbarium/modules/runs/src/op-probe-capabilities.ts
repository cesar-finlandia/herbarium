import type { ModuleContext } from "@fp/contract";
import { ok } from "@fp/kernel";
import type { Result } from "@fp/kernel";
import type { In, Out } from "./types.js";

export async function probeCapabilities(
  ctx: ModuleContext,
  input: In<"probe_capabilities">,
): Promise<Result<Out<"probe_capabilities">>> {
  const device = await ctx.ai.call({
    role: "probe@on_device",
    instructions: input.browser,
    untrusted: [],
  });
  const text = device.status === "ok" ? device.value.text : "";
  const onDevice = text === "available" || text === "downloadable" || text === "downloading"
    ? text
    : "unavailable";
  const cloud = await ctx.ai.call({
    role: "probe@in_cloud",
    instructions: input.browser,
    untrusted: [],
  });
  return ok({
    onDevice,
    cloud: cloud.status === "ok" && cloud.value.text === "reachable",
  });
}
