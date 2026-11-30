import { describe, expect, it } from "vitest";
import { ok } from "@fp/kernel";
import { probeCapabilities } from "../src/op-probe-capabilities.js";
import { moduleContext } from "./support/context.js";

function answer(text: string): Record<string, unknown> {
  return {
    text,
    tokensIn: 1,
    tokensOut: 1,
    costMicros: 1,
    model: "fixture-probe",
    provider: "fixture",
    cacheStatus: "bypass",
  };
}

describe("probeCapabilities", () => {
  it("an available on-device model is reported with a reachable cloud", async () => {
    const ctx = moduleContext("runs", {}, {
      "probe@on_device": answer("available"),
      "probe@in_cloud": answer("reachable"),
    });
    expect(await probeCapabilities(ctx, { browser: "fixture-browser" })).toEqual(ok({
      onDevice: "available",
      cloud: true,
    }));
  });

  it("a downloadable model is reported", async () => {
    const ctx = moduleContext("runs", {}, {
      "probe@on_device": answer("downloadable"),
      "probe@in_cloud": answer("offline"),
    });
    expect(await probeCapabilities(ctx, { browser: "fixture-browser" })).toEqual(ok({
      onDevice: "downloadable",
      cloud: false,
    }));
  });

  it("an unknown answer is unavailable", async () => {
    const ctx = moduleContext("runs", {}, {
      "probe@on_device": answer("maybe-later"),
      "probe@in_cloud": answer("reachable"),
    });
    expect(await probeCapabilities(ctx, { browser: "fixture-browser" })).toEqual(ok({
      onDevice: "unavailable",
      cloud: true,
    }));
  });

  it("a failing port gives unavailable and no cloud", async () => {
    const ctx = moduleContext("runs");
    expect(await probeCapabilities(ctx, { browser: "fixture-browser" })).toEqual(ok({
      onDevice: "unavailable",
      cloud: false,
    }));
  });
});
