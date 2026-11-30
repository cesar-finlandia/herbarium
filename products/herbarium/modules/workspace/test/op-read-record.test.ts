import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { err, makeError, ok } from "@fp/kernel";
import { contract as circleContract } from "../../circle/contract/index.js";
import { contract as recordsContract } from "../../records/contract/index.js";
import { readRecord } from "../src/op-read-record.js";
import { moduleContext } from "./support/context.js";

const AT = "2026-11-24T09:00:00.000Z";
const EARLY = "2026-11-24T08:00:00.000Z";
const LATE = "2026-11-24T10:00:00.000Z";

const detail = {
  head: {
    id: "s-1",
    ref: { dayLogId: "dl-1", createdAt: AT, photoCount: 1 },
    status: {
      identity: { name: "Oak", rank: "species" },
      flags: { state: "draft", lane: "on_device", sensitive: false },
    },
  },
  body: {
    photos: [{ id: "p-1", ref: "photo-1", meta: { organ: "leaf", size: { width: 1, height: 1 } } }],
    traits: [{ trait: "leaf", value: "oval", unit: "shape" }],
    lineage: ["Oak"],
  },
  note: "One sentence.",
};

function modelEvent(id: string, at: string): unknown {
  return {
    id,
    who: { kind: "agent", actor: "model", at },
    what: { text: "Identified.", specimenId: "s-1" },
  };
}

function circleEvent(id: string, at: string): unknown {
  return {
    id,
    who: { kind: "person", actor: "Ana", at },
    what: { text: "Agreed.", specimenId: "s-1" },
  };
}

function harness(mode: "ok" | "circleFails" | "missing" = "ok"): ReturnType<typeof moduleContext> {
  const records = createContractDouble(recordsContract);
  const circle = createContractDouble(circleContract);
  records.operations.get_record = async () => {
    if (mode === "missing") {
      return err(
        makeError({
          class: "not_found",
          code: "records.not_found",
          userMessage: "Missing.",
          operatorDetail: "records.not_found: no record",
          retryable: false,
        }),
      );
    }
    return ok({
      detail,
      events: [modelEvent("m-1", AT), modelEvent("m-2", LATE)],
      keys: { record: "key-2", dayLog: "key-1" },
    });
  };
  circle.operations.activity_timeline = async () => {
    if (mode === "circleFails") {
      return err(
        makeError({
          class: "not_found",
          code: "circle.not_found",
          userMessage: "Missing.",
          operatorDetail: "circle.not_found: no record",
          retryable: false,
        }),
      );
    }
    return ok({ items: [circleEvent("c-1", EARLY)], nextCursor: "" });
  };
  return moduleContext("workspace", { records, circle });
}

describe("read_record", () => {
  it("the model's events and the circle's events are merged in time order", async () => {
    const out = await readRecord(harness(), { specimenId: "s-1" });
    expect(out).toEqual({
      status: "ok",
      value: {
        detail,
        activity: [circleEvent("c-1", EARLY), modelEvent("m-1", AT), modelEvent("m-2", LATE)],
      },
    });
  });

  it("a circle failure keeps the record's own events", async () => {
    const out = await readRecord(harness("circleFails"), { specimenId: "s-1" });
    expect(out).toEqual({
      status: "ok",
      value: { detail, activity: [modelEvent("m-1", AT), modelEvent("m-2", LATE)] },
    });
  });

  it("the activity is asked by the record key", async () => {
    const seen: unknown[] = [];
    const records = createContractDouble(recordsContract);
    records.operations.get_record = async () => ok({ detail, events: [], keys: { record: "key-2", dayLog: "key-1" } });
    const circle = createContractDouble(circleContract);
    circle.operations.activity_timeline = async (input) => {
      seen.push(input);
      return ok({ items: [], nextCursor: "" });
    };
    const out = await readRecord(moduleContext("workspace", { records, circle }), { specimenId: "s-1" });
    expect(out.status).toBe("ok");
    expect(seen).toEqual([{ specimenId: "key-2", limit: 50 }]);
  });

  it("an unknown specimen is not_found", async () => {
    const out = await readRecord(harness("missing"), { specimenId: "s-9" });
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.not_found");
  });
});
