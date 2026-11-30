import { describe, expect, it } from "vitest";
import { ok } from "@fp/kernel";
import { laneDecision } from "../src/op-lane-decision.js";
import { moduleContext } from "./support/context.js";

describe("laneDecision", () => {
  it("a sensitive specimen never gets the cloud in any mode", async () => {
    const ctx = moduleContext("runs");
    const modes = ["prefer_on_device", "only_on_device", "prefer_in_cloud",
      "only_in_cloud"] as const;
    for (const mode of modes) {
      const result = await laneDecision(ctx, {
        mode,
        tie: true,
        sensitive: true,
        online: true,
        capReached: false,
      });
      if (result.status !== "ok") throw new Error("expected a decision");
      expect(result.value.lane).not.toBe("in_cloud");
      expect(result.value.reason).toBe("sensitive_lock");
    }
  });

  it("a sensitive specimen with only_in_cloud gets no lane", async () => {
    const ctx = moduleContext("runs");
    const result = await laneDecision(ctx, {
      mode: "only_in_cloud",
      tie: false,
      sensitive: true,
      online: true,
      capReached: false,
    });
    expect(result).toEqual(ok({ reason: "sensitive_lock", queued: false }));
  });

  it("forest mode stays on the device", async () => {
    const ctx = moduleContext("runs");
    for (const tie of [false, true]) {
      const result = await laneDecision(ctx, {
        mode: "only_on_device",
        tie,
        sensitive: false,
        online: true,
        capReached: false,
      });
      expect(result).toEqual(ok({ lane: "on_device", reason: "forest_mode", queued: false }));
    }
  });

  it("only_in_cloud offline is queued", async () => {
    const ctx = moduleContext("runs");
    const result = await laneDecision(ctx, {
      mode: "only_in_cloud",
      tie: false,
      sensitive: false,
      online: false,
      capReached: false,
    });
    expect(result).toEqual(ok({ reason: "offline", queued: true }));
  });

  it("prefer_on_device with a tie goes to the cloud when online and under the cap", async () => {
    const ctx = moduleContext("runs");
    const result = await laneDecision(ctx, {
      mode: "prefer_on_device",
      tie: true,
      sensitive: false,
      online: true,
      capReached: false,
    });
    expect(result).toEqual(ok({ lane: "in_cloud", reason: "tie_escalation", queued: false }));
  });

  it("prefer_on_device with a tie offline is queued and with the cap reached is not", async () => {
    const ctx = moduleContext("runs");
    const offline = await laneDecision(ctx, {
      mode: "prefer_on_device",
      tie: true,
      sensitive: false,
      online: false,
      capReached: false,
    });
    expect(offline).toEqual(ok({ reason: "offline", queued: true }));
    const capped = await laneDecision(ctx, {
      mode: "prefer_on_device",
      tie: true,
      sensitive: false,
      online: true,
      capReached: true,
    });
    expect(capped).toEqual(ok({ reason: "cap_reached", queued: false }));
  });

  it("prefer_in_cloud falls back to the device offline", async () => {
    const ctx = moduleContext("runs");
    const offline = await laneDecision(ctx, {
      mode: "prefer_in_cloud",
      tie: false,
      sensitive: false,
      online: false,
      capReached: false,
    });
    expect(offline).toEqual(ok({ lane: "on_device", reason: "offline", queued: false }));
    const online = await laneDecision(ctx, {
      mode: "prefer_in_cloud",
      tie: false,
      sensitive: false,
      online: true,
      capReached: false,
    });
    expect(online).toEqual(ok({ lane: "in_cloud", reason: "device_default", queued: false }));
  });

  it("prefer_on_device without a tie stays on the device", async () => {
    const ctx = moduleContext("runs");
    const result = await laneDecision(ctx, {
      mode: "prefer_on_device",
      tie: false,
      sensitive: false,
      online: true,
      capReached: false,
    });
    expect(result).toEqual(ok({ lane: "on_device", reason: "device_default", queued: false }));
  });
});
