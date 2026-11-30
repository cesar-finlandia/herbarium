import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { err, makeError, ok } from "@fp/kernel";
import { contract as placesContract } from "../../places/contract/index.js";
import { contract as recordsContract } from "../../records/contract/index.js";
import { contract as rulesContract } from "../../rules/contract/index.js";
import { confirmRecord } from "../src/op-confirm-record.js";
import { moduleContext } from "./support/context.js";

const head = { id: "sp-1", ref: { dayLogId: "dl-1", createdAt: "2026-11-24T09:00:00.000Z", photoCount: 1 }, status: { identity: { name: "Oak", rank: "species" as const }, flags: { state: "confirmed" as const, sensitive: false } } };

function harness(over: { admitted?: boolean; rank?: string; taxonId?: string; confirm?: "ok" | "conflict"; pin?: "ok" | "missing" | "error" } = {}): { ctx: ReturnType<typeof moduleContext> } {
  const rules = createContractDouble(rulesContract);
  rules.operations.suggestion_check = async () => ok({ admitted: over.admitted ?? true, agree: 1, total: 1 });
  rules.operations.admit_rank = async () => ok({ rank: over.rank ?? "genus", taxonId: over.taxonId ?? "tx-g", candidates: [], tie: false });
  const records = createContractDouble(recordsContract);
  records.operations.get_record = async () => ok({
    detail: {
      head: { id: "sp-1", ref: { dayLogId: "dl-1", createdAt: "2026-11-24T09:00:00.000Z", photoCount: 1 }, status: { identity: {}, flags: { state: "draft", sensitive: false } } },
      body: { photos: [], traits: [{ trait: "leaf.margin", value: "lobed" }], lineage: [] },
    },
    events: [],
  });
  records.operations.confirm_species = async () => {
    if (over.confirm === "conflict") return err(makeError({ class: "conflict", code: "records.conflict", userMessage: "Changed.", operatorDetail: "records.conflict: already confirmed", retryable: false }));
    return ok({ specimen: head });
  };
  const places = createContractDouble(placesContract);
  places.operations.place_specimen = async () => {
    if (over.pin === "missing") return err(makeError({ class: "validation", code: "places.rejected", userMessage: "No pin.", operatorDetail: "places.rejected: no point and no pin for specimen", retryable: false }));
    if (over.pin === "error") return err(makeError({ class: "validation", code: "places.rejected", userMessage: "Bad.", operatorDetail: "places.rejected: bad cell", retryable: false }));
    return ok({ cell: "cell", coarse: false });
  };
  return { ctx: moduleContext("workspace", { rules, records, places }) };
}

describe("confirm_record", () => {
  it("a species admitted by the traits is confirmed", async () => {
    const h = harness();
    const out = await confirmRecord(h.ctx, { opId: "op-1", specimenId: "sp-1", taxonId: "tx-1", rank: "species" });
    expect(out).toEqual({ status: "ok", value: { specimen: head } });
  });

  it("a species the traits contradict is refused", async () => {
    const h = harness({ admitted: false });
    const out = await confirmRecord(h.ctx, { opId: "op-1", specimenId: "sp-1", taxonId: "tx-1", rank: "species" });
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.rejected");
    expect(out.error.operatorDetail).toContain("the traits do not admit this species");
  });

  it("a genus is confirmed only when it is the admitted genus", async () => {
    const good = harness({ rank: "genus", taxonId: "tx-g" });
    expect(await confirmRecord(good.ctx, { opId: "op-1", specimenId: "sp-1", taxonId: "tx-g", rank: "genus" })).toEqual({ status: "ok", value: { specimen: head } });
    const bad = harness({ rank: "genus", taxonId: "tx-other" });
    const out = await confirmRecord(bad.ctx, { opId: "op-1", specimenId: "sp-1", taxonId: "tx-g", rank: "genus" });
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.rejected");
  });

  it("a confirmed record cannot be confirmed again", async () => {
    const h = harness({ confirm: "conflict" });
    const out = await confirmRecord(h.ctx, { opId: "op-1", specimenId: "sp-1", taxonId: "tx-1", rank: "species" });
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.conflict");
  });

  it("a missing pin does not stop the confirmation", async () => {
    const h = harness({ pin: "missing" });
    const out = await confirmRecord(h.ctx, { opId: "op-1", specimenId: "sp-1", taxonId: "tx-1", rank: "species" });
    expect(out).toEqual({ status: "ok", value: { specimen: head } });
  });
});
