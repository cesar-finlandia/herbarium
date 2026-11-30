import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { err, makeError, ok } from "@fp/kernel";
import { contract as recordsContract } from "../../records/contract/index.js";
import { manageRecords } from "../src/op-manage-records.js";
import { moduleContext } from "./support/context.js";

const row = { id: "sp-1", ref: { dayLogId: "dl-1", createdAt: "2026-11-24T09:00:00.000Z", photoCount: 1 }, status: { identity: {}, flags: { state: "draft" as const, sensitive: false } } };

function harness(mode: "ok" | "error" = "ok"): { ctx: ReturnType<typeof moduleContext>; seen: unknown[] } {
  const seen: unknown[] = [];
  const records = createContractDouble(recordsContract);
  records.operations.list_records = async (input) => {
    seen.push(input);
    if (mode === "error") return err(makeError({ class: "not_found", code: "records.not_found", userMessage: "Missing.", operatorDetail: "records.not_found: no log", retryable: false }));
    return ok({ items: [row], nextCursor: "cursor-1" });
  };
  records.operations.record_counts = async (input) => {
    seen.push(input);
    return ok({ records: 1, species: 1, tiesResolved: 0 });
  };
  return { ctx: moduleContext("workspace", { records }), seen };
}

describe("manage_records", () => {
  it("rows and counts come from the records module", async () => {
    const h = harness();
    const out = await manageRecords(h.ctx, {});
    expect(out).toEqual({ status: "ok", value: { rows: [row], records: 1, species: 1, tiesResolved: 0 } });
  });

  it("the day-log and state filters are passed through", async () => {
    const h = harness();
    await manageRecords(h.ctx, { dayLogId: "dl-1", state: "draft" });
    expect((h.seen[0] as { dayLogId: string; state: string }).dayLogId).toBe("dl-1");
    expect((h.seen[0] as { dayLogId: string; state: string }).state).toBe("draft");
    expect((h.seen[1] as { dayLogId: string }).dayLogId).toBe("dl-1");
  });

  it("a records error is returned unchanged", async () => {
    const h = harness("error");
    const out = await manageRecords(h.ctx, {});
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.not_found");
  });
});
