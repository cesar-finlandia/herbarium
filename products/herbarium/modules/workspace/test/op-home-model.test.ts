import { describe, expect, it } from "vitest";
import { err, makeError, ok } from "@fp/kernel";
import { createContractDouble } from "@fp/contract/testkit";
import { contract as circleContract } from "../../circle/contract/index.js";
import { contract as recordsContract } from "../../records/contract/index.js";
import { contract as runsContract } from "../../runs/contract/index.js";
import { homeModel } from "../src/op-home-model.js";
import { moduleContext } from "./support/context.js";

const AT = "2026-11-24T09:00:00.000Z";

function head(id: string): unknown {
  return {
    id,
    ref: { dayLogId: "dl-1", createdAt: AT, photoCount: 1 },
    status: {
      identity: { name: "Oak", rank: "species" },
      flags: { state: "draft", lane: "on_device", sensitive: false },
    },
  };
}

function event(id: string, at: string): unknown {
  return {
    id,
    who: { kind: "agent", actor: "model", at },
    what: { text: "One sentence.", specimenId: "s-1" },
  };
}

function harness(options: {
  counts?: { records: number; species: number; tiesResolved: number };
  confirmed?: unknown[];
  all?: unknown[];
  cloudCalls?: number;
  circleFails?: boolean;
} = {}): ReturnType<typeof moduleContext> {
  const records = createContractDouble(recordsContract);
  const runs = createContractDouble(runsContract);
  const circle = createContractDouble(circleContract);
  const counts = options.counts ?? { records: 0, species: 0, tiesResolved: 0 };
  const confirmed = options.confirmed ?? [];
  const all = options.all ?? [];
  records.operations.record_counts = async () => ok(counts);
  records.operations.list_records = async (input) =>
    ok(
      (input as { state?: string }).state === "confirmed"
        ? { items: confirmed, nextCursor: "" }
        : { items: all, nextCursor: "" },
    );
  runs.operations.lane_compare = async () =>
    ok({ onDeviceShare: 1, cloudCalls: options.cloudCalls ?? 0, costMicros: 0 });
  circle.operations.activity_timeline = async () => {
    if (options.circleFails === true) {
      return err(
        makeError({
          class: "not_found",
          code: "circle.not_found",
          userMessage: "Missing.",
          operatorDetail: "circle.not_found: no log",
          retryable: false,
        }),
      );
    }
    return ok({ items: [event("e-1", AT)], nextCursor: "" });
  };
  return moduleContext("workspace", { records, runs, circle });
}

describe("home_model", () => {
  it("an empty account returns zeros and empty lists", async () => {
    const out = await homeModel(harness(), {});
    expect(out).toEqual({
      status: "ok",
      value: { confirmed: 0, total: 0, tiesResolvedOffline: 0, latest: [], activity: [event("e-1", AT)] },
    });
  });

  it("confirmed and total come from the records module", async () => {
    const out = await homeModel(harness({
      counts: { records: 3, species: 2, tiesResolved: 0 },
      confirmed: [head("s-1"), head("s-2")],
      all: [head("s-1"), head("s-2"), head("s-3")],
    }), { dayLogId: "dl-1" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.confirmed).toBe(2);
    expect(out.value.total).toBe(3);
  });

  it("resolved ties minus cloud calls are the offline ties", async () => {
    const some = await homeModel(harness({
      counts: { records: 6, species: 4, tiesResolved: 5 },
      cloudCalls: 2,
    }), { dayLogId: "dl-1" });
    expect(some.status).toBe("ok");
    if (some.status !== "ok") return;
    expect(some.value.tiesResolvedOffline).toBe(3);
    const clamped = await homeModel(harness({
      counts: { records: 6, species: 4, tiesResolved: 5 },
      cloudCalls: 9,
    }), { dayLogId: "dl-1" });
    expect(clamped.status).toBe("ok");
    if (clamped.status !== "ok") return;
    expect(clamped.value.tiesResolvedOffline).toBe(0);
  });

  it("the latest five records are listed", async () => {
    const all = ["s-1", "s-2", "s-3", "s-4", "s-5", "s-6", "s-7"].map(head);
    const out = await homeModel(harness({ all }), { dayLogId: "dl-1" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.latest).toEqual(all.slice(0, 5));
  });

  it("a circle failure gives an empty activity", async () => {
    const out = await homeModel(harness({ circleFails: true }), { dayLogId: "dl-1" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.activity).toEqual([]);
  });
});
