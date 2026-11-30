import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { err, makeError, ok } from "@fp/kernel";
import { contract as recordsContract } from "../../records/contract/index.js";
import { manageOuting } from "../src/op-manage-outing.js";
import { moduleContext } from "./support/context.js";

const milestone = { kind: "label", at: "2026-11-24T09:00:00.000Z", text: "label" };

function harness(mode: "ok" | "missing" = "ok"): { ctx: ReturnType<typeof moduleContext>; sheets: unknown[] } {
  const sheets: unknown[] = [];
  const records = createContractDouble(recordsContract);
  records.operations.set_outing_sheet = async (input) => {
    sheets.push(input);
    if (mode === "missing") return err(makeError({ class: "not_found", code: "records.not_found", userMessage: "Missing.", operatorDetail: "records.not_found: no log", retryable: false }));
    return ok({ targets: 2 });
  };
  records.operations.outing_progress = async () => ok({ confirmed: 1, total: 2, open: ["Oak"] });
  records.operations.derive_milestones = async () => ok({ milestones: [milestone] });
  return { ctx: moduleContext("workspace", { records }), sheets };
}

describe("manage_outing", () => {
  it("a sheet is set and its progress returned", async () => {
    const h = harness();
    const out = await manageOuting(h.ctx, { opId: "op-1", dayLogId: "dl-1", targets: ["Oak", "Beech"] });
    expect(out).toEqual({ status: "ok", value: { confirmed: 1, total: 2, open: ["Oak"], milestones: [milestone] } });
    expect(h.sheets.length).toBe(1);
  });

  it("no targets only reads the progress", async () => {
    const h = harness();
    const out = await manageOuting(h.ctx, { opId: "op-1", dayLogId: "dl-1" });
    expect(out).toEqual({ status: "ok", value: { confirmed: 1, total: 2, open: ["Oak"], milestones: [milestone] } });
    expect(h.sheets.length).toBe(0);
  });

  it("milestones come from the records module", async () => {
    const h = harness();
    const out = await manageOuting(h.ctx, { opId: "op-1", dayLogId: "dl-1" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.milestones).toEqual([milestone]);
  });

  it("an unknown day-log is not_found", async () => {
    const h = harness("missing");
    const out = await manageOuting(h.ctx, { opId: "op-1", dayLogId: "dl-9", targets: ["Oak"] });
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.not_found");
  });
});
