import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { err, makeError, ok } from "@fp/kernel";
import { contract as recordsContract } from "../../records/contract/index.js";
import { circleFailure, dayRefOf, recordKeyOf } from "../src/circle-keys.js";
import { moduleContext } from "./support/context.js";

const AT = "2026-11-24T09:00:00.000Z";

function log(id: string, name: string): unknown {
  return { id, label: { name }, when: { day: AT, specimenCount: 1 } };
}

function harness(): ReturnType<typeof moduleContext> {
  const records = createContractDouble(recordsContract);
  records.operations.list_day_logs = async (input) => {
    const cursor = (input as { cursor?: string }).cursor;
    if (cursor === "c2") {
      return ok({
        items: [log("dl-2", "Second walk")],
        nextCursor: "",
        keys: [{ dayLogId: "dl-2", key: "key-2" }],
      });
    }
    return ok({
      items: [log("dl-1", "Dawn walk")],
      nextCursor: "c2",
      keys: [{ dayLogId: "dl-1", key: "key-1" }],
    });
  };
  records.operations.get_record = async (input) => {
    if ((input as { specimenId: string }).specimenId !== "sp-1") {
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
      detail: {
        head: { id: "sp-1", ref: { dayLogId: "dl-1", createdAt: AT, photoCount: 0 }, status: { identity: {}, flags: { state: "draft", sensitive: false } } },
        body: { photos: [], traits: [{ trait: "leaf.margin", value: "lobed" }], lineage: [] },
      },
      events: [],
      keys: { record: "key-9", dayLog: "key-1" },
    });
  };
  return moduleContext("workspace", { records });
}

describe("circle-keys", () => {
  it("a day-log answers its key from the second page", async () => {
    const out = await dayRefOf(harness(), "dl-2");
    expect(out).toEqual({
      status: "ok",
      value: { key: "key-2", label: { name: "Second walk" }, day: AT },
    });
  });

  it("an unknown day-log answers null", async () => {
    const out = await dayRefOf(harness(), "dl-9");
    expect(out).toEqual({ status: "ok", value: null });
  });

  it("a record on this device answers its record key and traits", async () => {
    const out = await recordKeyOf(harness(), "sp-1");
    expect(out).toEqual({
      status: "ok",
      value: { key: "key-9", traits: [{ trait: "leaf.margin", value: "lobed" }] },
    });
  });

  it("a record that is not here answers its own id and no traits", async () => {
    const out = await recordKeyOf(harness(), "sp-9");
    expect(out).toEqual({ status: "ok", value: { key: "sp-9", traits: null } });
  });

  it("a store failure of the circle becomes workspace.store_unavailable", async () => {
    const out = circleFailure({
      status: "error",
      error: makeError({
        class: "upstream_unavailable",
        code: "circle.store_unavailable",
        userMessage: "The store is down.",
        operatorDetail: "circle.store_unavailable: dial timed out",
        retryable: true,
      }),
    });
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.store_unavailable");
    expect(out.error.class).toBe("upstream_unavailable");
  });
});
