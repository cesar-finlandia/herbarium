import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { ok } from "@fp/kernel";
import { contract as recordsContract } from "../../records/contract/index.js";
import { listDayLogs } from "../src/op-list-day-logs.js";
import { moduleContext } from "./support/context.js";

const AT = "2026-11-24T09:00:00.000Z";

function log(id: string, name: string): unknown {
  return { id, label: { name }, when: { day: AT, specimenCount: 1 } };
}

function harness(): { ctx: ReturnType<typeof moduleContext>; seen: unknown[] } {
  const seen: unknown[] = [];
  const records = createContractDouble(recordsContract);
  records.operations.list_day_logs = async (input) => {
    seen.push(input);
    const cursor = (input as { cursor?: string }).cursor;
    if (cursor === "cursor-2") {
      return ok({ items: [log("dl-2", "Second walk")], nextCursor: "" });
    }
    return ok({ items: [log("dl-1", "Dawn walk")], nextCursor: "cursor-2" });
  };
  return { ctx: moduleContext("workspace", { records }), seen };
}

describe("list_day_logs", () => {
  it("day-logs are listed", async () => {
    const h = harness();
    const out = await listDayLogs(h.ctx, {});
    expect(out).toEqual({
      status: "ok",
      value: { items: [log("dl-1", "Dawn walk")], nextCursor: "cursor-2" },
    });
  });

  it("paging follows the cursor", async () => {
    const h = harness();
    const out = await listDayLogs(h.ctx, { cursor: "cursor-2", limit: 25 });
    expect(out).toEqual({
      status: "ok",
      value: { items: [log("dl-2", "Second walk")], nextCursor: "" },
    });
    expect(h.seen).toEqual([{ cursor: "cursor-2", limit: 25 }]);
  });

  it("the keys of the listed day-logs are passed on", async () => {
    const records = createContractDouble(recordsContract);
    records.operations.list_day_logs = async () =>
      ok({
        items: [log("dl-1", "Dawn walk")],
        nextCursor: "",
        keys: [{ dayLogId: "dl-1", key: "key-1" }],
      });
    const out = await listDayLogs(moduleContext("workspace", { records }), {});
    expect(out).toEqual({
      status: "ok",
      value: {
        items: [log("dl-1", "Dawn walk")],
        nextCursor: "",
        keys: [{ dayLogId: "dl-1", key: "key-1" }],
      },
    });
  });
});
