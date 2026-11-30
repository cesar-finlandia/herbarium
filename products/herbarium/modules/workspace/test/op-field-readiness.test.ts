import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { ok } from "@fp/kernel";
import { contract as keysContract } from "../../keys/contract/index.js";
import { contract as runsContract } from "../../runs/contract/index.js";
import { fieldReadiness } from "../src/op-field-readiness.js";
import { moduleContext } from "./support/context.js";

const pack = {
  id: "pack-1",
  about: { title: "Flora", region: "North", credit: { licence: "CC-BY", attribution: "A key." } },
  files: { sizeBytes: 10, photos: 2, updatedAt: "2026-11-24T09:00:00.000Z" },
};

function harness(caps: { onDevice: string; cloud: boolean; packs: number }): {
  ctx: ReturnType<typeof moduleContext>;
} {
  const runs = createContractDouble(runsContract);
  const keys = createContractDouble(keysContract);
  runs.operations.probe_capabilities = async () =>
    ok({ onDevice: caps.onDevice, cloud: caps.cloud });
  keys.operations.list_packs = async () =>
    ok({
      items: Array.from({ length: caps.packs }, () => pack),
      nextCursor: "cursor-1",
    });
  return { ctx: moduleContext("workspace", { runs, keys }) };
}

describe("field_readiness", () => {
  it("all four checks ready give ready", async () => {
    const h = harness({ onDevice: "available", cloud: true, packs: 2 });
    const out = await fieldReadiness(h.ctx, { browser: "ready", pending: 0 });
    expect(out).toEqual({
      status: "ok",
      value: {
        checks: [
          { item: "shell", ready: true, detail: "The app opens with no signal." },
          { item: "model", ready: true, detail: "The on-device model is ready." },
          { item: "packs", ready: true, detail: "2 key packs are on this device." },
          { item: "sync", ready: true, detail: "No record is waiting to sync." },
        ],
        ready: true,
      },
    });
  });

  it("without a pending count the store is not ready", async () => {
    const h = harness({ onDevice: "available", cloud: true, packs: 1 });
    const out = await fieldReadiness(h.ctx, { browser: "ready" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.ready).toBe(false);
    expect(out.value.checks.find((check) => check.item === "sync")).toEqual({
      item: "sync",
      ready: false,
      detail: "No sync has run yet. Press Sync now.",
    });
  });

  it("one waiting record is named", async () => {
    const h = harness({ onDevice: "available", cloud: true, packs: 1 });
    const out = await fieldReadiness(h.ctx, { browser: "ready", pending: 1 });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.ready).toBe(false);
    expect(out.value.checks.find((check) => check.item === "sync")?.detail).toBe(
      "1 record is waiting to sync.",
    );
  });

  it("several waiting records are counted", async () => {
    const h = harness({ onDevice: "available", cloud: true, packs: 1 });
    const out = await fieldReadiness(h.ctx, { browser: "ready", pending: 3 });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.ready).toBe(false);
    expect(out.value.checks.find((check) => check.item === "sync")?.detail).toBe(
      "3 records are waiting to sync.",
    );
  });

  it("nothing waiting is ready", async () => {
    const h = harness({ onDevice: "available", cloud: true, packs: 1 });
    const out = await fieldReadiness(h.ctx, { browser: "ready", pending: 0 });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.checks.find((check) => check.item === "sync")).toEqual({
      item: "sync",
      ready: true,
      detail: "No record is waiting to sync.",
    });
  });

  it("a missing model is named", async () => {
    const h = harness({ onDevice: "unavailable", cloud: true, packs: 1 });
    const out = await fieldReadiness(h.ctx, { browser: "ready" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.ready).toBe(false);
    const model = out.value.checks.find((check) => check.item === "model");
    expect(model?.detail).toBe("This browser cannot run an on-device model.");
  });

  it("no pack is named", async () => {
    const h = harness({ onDevice: "available", cloud: true, packs: 0 });
    const out = await fieldReadiness(h.ctx, { browser: "ready" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.ready).toBe(false);
    const packs = out.value.checks.find((check) => check.item === "packs");
    expect(packs?.detail).toBe("No key pack is on this device yet.");
  });

  it("an unreachable cloud is named", async () => {
    const h = harness({ onDevice: "available", cloud: false, packs: 1 });
    const out = await fieldReadiness(h.ctx, { browser: "ready" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.ready).toBe(false);
    const sync = out.value.checks.find((check) => check.item === "sync");
    expect(sync?.detail).toBe("New records stay on this device until you are back online.");
  });

  it("one pack uses the singular", async () => {
    const h = harness({ onDevice: "available", cloud: true, packs: 1 });
    const out = await fieldReadiness(h.ctx, { browser: "ready" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    const packs = out.value.checks.find((check) => check.item === "packs");
    expect(packs).toEqual({ item: "packs", ready: true, detail: "1 key pack is on this device." });
  });

  it("the checks are in the documented order", async () => {
    const h = harness({ onDevice: "downloading", cloud: false, packs: 0 });
    const out = await fieldReadiness(h.ctx, { browser: "cold" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.checks.map((check) => check.item)).toEqual(["shell", "model", "packs", "sync"]);
    expect(out.value.ready).toBe(false);
  });
});
