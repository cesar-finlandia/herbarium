import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { ok } from "@fp/kernel";
import { contract as runsContract } from "../../runs/contract/index.js";
import { contract as settingsContract } from "../../settings/contract/index.js";
import { chooseLane } from "../src/lane.js";
import { moduleContext } from "./support/context.js";

function doubles(over: {
  forestMode?: boolean;
  defaultLane?: "prefer_on_device" | "only_on_device" | "prefer_in_cloud" | "only_in_cloud";
  pauseCloud?: boolean;
  cloud?: boolean;
  capAllowed?: boolean;
  decision?: { lane?: "on_device" | "in_cloud"; reason: "device_default" | "tie_escalation" | "sensitive_lock" | "forest_mode" | "offline" | "cap_reached"; queued: boolean };
}): Record<string, { operations: Record<string, unknown> }> {
  const settings = createContractDouble(settingsContract);
  settings.operations.get_settings = async () => ok({ settings: { lanes: { defaultLane: over.defaultLane ?? "prefer_on_device", forestMode: over.forestMode ?? false }, limits: { dailyCloudCap: 10, retentionDays: 30 }, sensitiveDefault: false } });
  settings.operations.operator_flags = async () => ok({ pauseCloud: over.pauseCloud ?? false, degradedBanner: false });
  const runs = createContractDouble(runsContract);
  runs.operations.probe_capabilities = async () => ok({ onDevice: "available" as const, cloud: over.cloud ?? true });
  runs.operations.cap_check = async () => ok({ remaining: over.capAllowed === false ? 0 : 5, allowed: over.capAllowed !== false });
  runs.operations.lane_decision = async () => ok(over.decision ?? { lane: "on_device" as const, reason: "device_default" as const, queued: false });
  return { settings, runs };
}

describe("lane", () => {
  it("forest mode chooses only_on_device", async () => {
    const ctx = moduleContext("workspace", doubles({ forestMode: true, defaultLane: "prefer_in_cloud", decision: { lane: "on_device", reason: "forest_mode", queued: false } }));
    const out = await chooseLane(ctx, { tie: false, sensitive: false });
    expect(out).toEqual({ status: "ok", value: { lane: "on_device", reason: "forest_mode", queued: false, state: "", mode: "only_on_device", capLimit: 10 } });
  });

  it("an operator pause turns an offline decision into the paused state", async () => {
    const ctx = moduleContext("workspace", doubles({ pauseCloud: true, cloud: true, decision: { reason: "offline", queued: true } }));
    const out = await chooseLane(ctx, { tie: true, sensitive: false });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.state).toBe("Paused by the operator");
    expect(out.value.lane).toBeUndefined();
  });

  it("an unreachable cloud is the cloud-unavailable state", async () => {
    const ctx = moduleContext("workspace", doubles({ cloud: false, decision: { reason: "offline", queued: true } }));
    const out = await chooseLane(ctx, { tie: true, sensitive: false });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.state).toBe("Cloud unavailable");
    expect(out.value.lane).toBeUndefined();
  });

  it("a reached cap is the cap state", async () => {
    const ctx = moduleContext("workspace", doubles({ capAllowed: false, decision: { reason: "cap_reached", queued: false } }));
    const out = await chooseLane(ctx, { tie: true, sensitive: false });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.state).toBe("Daily cap reached");
    expect(out.value.lane).toBeUndefined();
  });

  it("a sensitive specimen never gets a cloud lane", async () => {
    const ctx = moduleContext("workspace", doubles({ defaultLane: "prefer_in_cloud", decision: { lane: "on_device", reason: "sensitive_lock", queued: false } }));
    const out = await chooseLane(ctx, { tie: false, sensitive: true });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.lane).not.toBe("in_cloud");
  });

  it("a tie with the cloud reachable and under the cap gets the cloud lane", async () => {
    const ctx = moduleContext("workspace", doubles({ defaultLane: "prefer_in_cloud", decision: { lane: "in_cloud", reason: "tie_escalation", queued: false } }));
    const out = await chooseLane(ctx, { tie: true, sensitive: false });
    expect(out).toEqual({ status: "ok", value: { lane: "in_cloud", reason: "tie_escalation", queued: false, state: "", mode: "prefer_in_cloud", capLimit: 10 } });
  });
});
