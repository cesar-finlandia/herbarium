import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { ok } from "@fp/kernel";
import { contract as circleContract } from "../../circle/contract/index.js";
import { contract as recordsContract } from "../../records/contract/index.js";
import { withdrawSharing } from "../src/op-withdraw-sharing.js";
import { moduleContext } from "./support/context.js";

const AT = "2026-11-24T09:00:00.000Z";

function harness(known: boolean): {
  ctx: ReturnType<typeof moduleContext>;
  withdrawn: unknown[];
} {
  const withdrawn: unknown[] = [];
  const records = createContractDouble(recordsContract);
  records.operations.list_day_logs = async () =>
    known
      ? ok({
          items: [{ id: "dl-1", label: { name: "Dawn walk" }, when: { day: AT, specimenCount: 1 } }],
          nextCursor: "",
          keys: [{ dayLogId: "dl-1", key: "key-1" }],
        })
      : ok({ items: [], nextCursor: "" });
  const circle = createContractDouble(circleContract);
  circle.operations.withdraw_shared = async (input) => {
    withdrawn.push(input);
    return ok({ removed: 1 });
  };
  return { ctx: moduleContext("workspace", { records, circle }), withdrawn };
}

describe("withdraw_sharing", () => {
  it("one day-log is withdrawn by its key", async () => {
    const h = harness(true);
    const out = await withdrawSharing(h.ctx, { opId: "op-1", dayLogId: "dl-1" });
    expect(out).toEqual({ status: "ok", value: { removed: 1 } });
    expect(h.withdrawn).toEqual([{ opId: "op-1", dayLogKey: "key-1" }]);
  });

  it("no day-log withdraws everything", async () => {
    const h = harness(true);
    const out = await withdrawSharing(h.ctx, { opId: "op-1" });
    expect(out).toEqual({ status: "ok", value: { removed: 1 } });
    expect(h.withdrawn).toEqual([{ opId: "op-1" }]);
  });

  it("an unknown day-log is not_found", async () => {
    const h = harness(false);
    const out = await withdrawSharing(h.ctx, { opId: "op-1", dayLogId: "dl-9" });
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.not_found");
    expect(h.withdrawn).toEqual([]);
  });
});
