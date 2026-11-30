import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { err, makeError, ok } from "@fp/kernel";
import { contract as circleContract } from "../../circle/contract/index.js";
import { contract as keysContract } from "../../keys/contract/index.js";
import { contract as recordsContract } from "../../records/contract/index.js";
import { contract as rulesContract } from "../../rules/contract/index.js";
import { collaborateCircle } from "../src/op-collaborate-circle.js";
import { moduleContext } from "./support/context.js";

const event = { id: "ev-1", who: { kind: "comment" as const, actor: "botanist", at: "2026-11-24T09:00:00.000Z" }, what: { text: "One sentence.", specimenId: "sp-1" } };

const sharedTraits = [{ trait: "leaf.apex", value: "pointed" }];

function harness(): { ctx: ReturnType<typeof moduleContext>; suggested: unknown[]; shared: unknown[] } {
  const suggested: unknown[] = [];
  const shared: unknown[] = [];
  const circle = createContractDouble(circleContract);
  circle.operations.read_shared = async (input) => {
    shared.push(input);
    return ok({ head: {}, content: { traits: sharedTraits, photos: [] }, viewer: "member" });
  };
  circle.operations.post_comment = async () => ok({ event });
  circle.operations.suggest_species = async (input) => {
    suggested.push(input);
    return ok({ event });
  };
  circle.operations.validate_record = async () => ok({ validations: 2 });
  const records = createContractDouble(recordsContract);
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
        head: { id: "sp-1", ref: { dayLogId: "dl-1", createdAt: "2026-11-24T09:00:00.000Z", photoCount: 1 }, status: { identity: {}, flags: { state: "draft", sensitive: false } } },
        body: { photos: [], traits: [{ trait: "leaf.margin", value: "lobed" }], lineage: [] },
      },
      events: [],
      keys: { record: "key-9", dayLog: "key-1" },
    });
  };
  const rules = createContractDouble(rulesContract);
  rules.operations.suggestion_check = async () => ok({ admitted: true, agree: 1, total: 1 });
  const keys = createContractDouble(keysContract);
  keys.operations.get_species = async () =>
    ok({ page: { head: { names: { name: "Sessile Oak" } }, body: {}, credits: [] } });
  return { ctx: moduleContext("workspace", { circle, records, rules, keys }), suggested, shared };
}

describe("collaborate_circle", () => {
  it("a comment returns the event", async () => {
    const h = harness();
    const out = await collaborateCircle(h.ctx, { opId: "op-1", specimenId: "sp-1", action: "comment", text: "One sentence." });
    expect(out).toEqual({ status: "ok", value: { event } });
  });

  it("a suggestion stores the record's traits", async () => {
    const h = harness();
    const out = await collaborateCircle(h.ctx, { opId: "op-1", specimenId: "sp-1", action: "suggest", taxonId: "tx-1" });
    expect(out).toEqual({ status: "ok", value: { event } });
    expect((h.suggested[0] as { traits: { trait: string }[] }).traits).toEqual([{ trait: "leaf.margin", value: "lobed" }]);
  });

  it("a validation returns the count", async () => {
    const h = harness();
    const out = await collaborateCircle(h.ctx, { opId: "op-1", specimenId: "sp-1", action: "validate" });
    expect(out).toEqual({ status: "ok", value: { validations: 2 } });
  });

  it("a comment without text is refused", async () => {
    const h = harness();
    const out = await collaborateCircle(h.ctx, { opId: "op-1", specimenId: "sp-1", action: "comment" });
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.rejected");
  });

  it("a suggestion without a taxon is refused", async () => {
    const h = harness();
    const out = await collaborateCircle(h.ctx, { opId: "op-1", specimenId: "sp-1", action: "suggest" });
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.rejected");
  });

  it("a member's suggestion takes the traits of the shared record", async () => {
    const h = harness();
    const out = await collaborateCircle(h.ctx, { opId: "op-1", specimenId: "sp-9", action: "suggest", taxonId: "tx-1" });
    expect(out).toEqual({ status: "ok", value: { event } });
    expect(h.shared).toEqual([{ recordKey: "sp-9" }]);
    expect((h.suggested[0] as { traits: unknown }).traits).toEqual(sharedTraits);
  });

  it("the ticked traits are the supporting traits", async () => {
    const h = harness();
    const ticked = [{ trait: "leaf.margin", value: "toothed" }];
    const out = await collaborateCircle(h.ctx, { opId: "op-1", specimenId: "sp-9", action: "suggest", taxonId: "tx-1", traits: ticked });
    expect(out).toEqual({ status: "ok", value: { event } });
    expect(h.shared).toEqual([]);
    expect((h.suggested[0] as { traits: unknown }).traits).toEqual(ticked);
  });

  it("the species name travels with the suggestion", async () => {
    const h = harness();
    const out = await collaborateCircle(h.ctx, { opId: "op-1", specimenId: "sp-1", action: "suggest", taxonId: "tx-1" });
    expect(out).toEqual({ status: "ok", value: { event } });
    expect((h.suggested[0] as { specimenId: string; taxonName: string }).specimenId).toBe("key-9");
    expect((h.suggested[0] as { specimenId: string; taxonName: string }).taxonName).toBe("Sessile Oak");
  });
});
