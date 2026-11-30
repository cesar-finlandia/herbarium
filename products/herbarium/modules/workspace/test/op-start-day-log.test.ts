import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { ok } from "@fp/kernel";
import { contract as recordsContract } from "../../records/contract/index.js";
import { startDayLog } from "../src/op-start-day-log.js";
import { moduleContext } from "./support/context.js";

const AT = "2026-11-24T09:00:00.000Z";
const dayLog = { id: "dl-1", label: { name: "Dawn walk" }, when: { day: AT, specimenCount: 0 } };

function harness(): { ctx: ReturnType<typeof moduleContext>; seen: unknown[] } {
  const seen: unknown[] = [];
  const records = createContractDouble(recordsContract);
  records.operations.create_day_log = async (input) => {
    seen.push(input);
    return ok({ dayLog });
  };
  return { ctx: moduleContext("workspace", { records }), seen };
}

describe("start_day_log", () => {
  it("a day-log is started", async () => {
    const h = harness();
    const out = await startDayLog(h.ctx, {
      opId: "op-1",
      name: "Dawn walk",
      placeName: "Meadow",
      day: AT,
    });
    expect(out).toEqual({ status: "ok", value: { dayLog } });
    expect(h.seen).toEqual([{ opId: "op-1", name: "Dawn walk", placeName: "Meadow", day: AT }]);
  });

  it("an empty name is refused", async () => {
    for (const name of ["", "   "]) {
      const h = harness();
      const out = await startDayLog(h.ctx, { opId: "op-1", name, day: AT });
      expect(out.status).toBe("error");
      if (out.status !== "error") return;
      expect(out.error.code).toBe("workspace.rejected");
      expect(h.seen).toEqual([]);
    }
  });
});
