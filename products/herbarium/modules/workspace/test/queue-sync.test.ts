import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { err, makeError, ok } from "@fp/kernel";
import { contract as keysContract } from "../../keys/contract/index.js";
import { contract as placesContract } from "../../places/contract/index.js";
import { contract as recordsContract } from "../../records/contract/index.js";
import { contract as rulesContract } from "../../rules/contract/index.js";
import { contract as runsContract } from "../../runs/contract/index.js";
import { contract as settingsContract } from "../../settings/contract/index.js";
import { captureSpecimen } from "../src/op-capture-specimen.js";
import { confirmRecord } from "../src/op-confirm-record.js";
import { identifySpecimen } from "../src/op-identify-specimen.js";
import { rejectRecord } from "../src/op-reject-record.js";
import { resolveTie } from "../src/op-resolve-tie.js";
import { moduleContext } from "./support/context.js";

const provenance = { via: { lane: "on_device" as const, model: "label" }, cost: { costMicros: 1, callId: "id-1" }, at: "2026-11-24T09:00:00.000Z" };

function queueing(records: { operations: Record<string, unknown> }, seen: { order: string[]; inputs: unknown[] }): void {
  records.operations.queue_pending_sync = async (input: unknown) => {
    seen.order.push("queue");
    seen.inputs.push(input);
    return ok({ pending: 1 });
  };
}

function captureHarness(seen: { order: string[]; inputs: unknown[] }): ReturnType<typeof moduleContext> {
  const records = createContractDouble(recordsContract);
  const head = { id: "sp-1", ref: { dayLogId: "dl-1", createdAt: "2026-11-24T09:00:00.000Z", photoCount: 1 }, status: { identity: {}, flags: { state: "draft", lane: "on_device", sensitive: false } } };
  records.operations.add_specimen = async () => ok({ specimen: head });
  records.operations.attach_photo = async () => ok({ photoId: "ph-1", photoCount: 1 });
  records.operations.get_record = async () => ok({
    detail: { head, body: { photos: [{ id: "ph-1", ref: "r-1", meta: { organ: "leaf" as const, size: { width: 1, height: 1 } } }], traits: [], lineage: [] } },
    events: [],
  });
  queueing(records, seen);
  return moduleContext("workspace", { records });
}

function identifyHarness(seen: { order: string[]; inputs: unknown[] }): ReturnType<typeof moduleContext> {
  const settings = createContractDouble(settingsContract);
  settings.operations.get_settings = async () => ok({ settings: { lanes: { defaultLane: "prefer_on_device", forestMode: false }, limits: { dailyCloudCap: 10, retentionDays: 30 }, sensitiveDefault: false } });
  settings.operations.operator_flags = async () => ok({ pauseCloud: false, degradedBanner: false });
  const runs = createContractDouble(runsContract);
  runs.operations.probe_capabilities = async () => ok({ onDevice: "available" as const, cloud: true });
  runs.operations.cap_check = async () => ok({ remaining: 5, allowed: true });
  runs.operations.lane_decision = async () => ok({ lane: "on_device" as const, reason: "device_default" as const, queued: false });
  runs.operations.start_run = async () => ok({ runId: "run-1", budgetCalls: 10 });
  let n = 0;
  runs.operations.record_call = async () => {
    n += 1;
    const text = n === 1 ? '{"traits":[{"trait":"leaf.margin","value":"serrate"}]}' : '{"traits":[]}';
    return ok({ text, provenance });
  };
  runs.operations.finish_run = async () => ok({ run: { id: "run-1", run: { startedAt: "2026-11-24T09:00:00.000Z", lane: "on_device" as const, outcome: "x" }, tally: { calls: 1, costMicros: 1 } } });
  const rules = createContractDouble(rulesContract);
  rules.operations.admit_rank = async () => ok({ candidates: [], tie: false });
  const records = createContractDouble(recordsContract);
  records.operations.get_record = async () => ok({
    detail: {
      head: { id: "sp-1", ref: { dayLogId: "dl-1", createdAt: "2026-11-24T09:00:00.000Z", photoCount: 1 }, status: { identity: {}, flags: { state: "draft", sensitive: false } } },
      body: { photos: [{ id: "ph-1", ref: "r-1", meta: { organ: "leaf" as const, size: { width: 1, height: 1 } } }], traits: [], lineage: [] },
    },
    events: [],
  });
  records.operations.save_traits = async () => {
    seen.order.push("save");
    return ok({ specimen: { id: "sp-1" } });
  };
  queueing(records, seen);
  return moduleContext("workspace", { settings, runs, rules, records });
}

function resolveHarness(seen: { order: string[]; inputs: unknown[] }, state: string): ReturnType<typeof moduleContext> {
  const settings = createContractDouble(settingsContract);
  settings.operations.get_settings = async () => ok({ settings: { lanes: { defaultLane: "prefer_on_device", forestMode: false }, limits: { dailyCloudCap: 10, retentionDays: 30 }, sensitiveDefault: false } });
  settings.operations.operator_flags = async () => ok({ pauseCloud: false, degradedBanner: false });
  const runs = createContractDouble(runsContract);
  runs.operations.probe_capabilities = async () => ok({ onDevice: "available" as const, cloud: true });
  runs.operations.cap_check = async () => ok({ remaining: 5, allowed: true });
  runs.operations.lane_decision = async () => ok({ lane: "on_device" as const, reason: "device_default" as const, queued: false });
  runs.operations.start_run = async () => ok({ runId: "run-1", budgetCalls: 10 });
  runs.operations.record_call = async () => ok({ text: '{"traits":[{"trait":"leaf.margin","value":"lobed"}]}', provenance });
  runs.operations.finish_run = async () => ok({ run: { id: "run-1", run: { startedAt: "2026-11-24T09:00:00.000Z", lane: "on_device" as const, outcome: "x" }, tally: { calls: 1, costMicros: 1 } } });
  const rules = createContractDouble(rulesContract);
  const cand = { names: { taxonId: "tx-a", name: "Oak A", authority: "Auth" }, meta: { family: "Fagaceae" }, fit: { agree: 1, total: 1, unseen: [] as string[] } };
  let a = 0;
  const seq = [
    { rank: "genus", taxonId: "tx-g", candidates: [cand, { ...cand, names: { taxonId: "tx-b", name: "Beech B", authority: "Auth" } }], tie: true },
    { rank: "species", taxonId: "tx-a", candidates: [cand], tie: false },
  ];
  rules.operations.admit_rank = async () => ok(seq[Math.min(a++, seq.length - 1)]);
  rules.operations.next_separating_trait = async () => ok({ trait: "leaf.margin" });
  const records = createContractDouble(recordsContract);
  records.operations.get_record = async () => ok({
    detail: {
      head: { id: "sp-1", ref: { dayLogId: "dl-1", createdAt: "2026-11-24T09:00:00.000Z", photoCount: 1 }, status: { identity: {}, flags: { state, sensitive: false } } },
      body: { photos: [{ id: "ph-1", ref: "r-1", meta: { organ: "leaf" as const, size: { width: 1, height: 1 } } }], traits: [{ trait: "leaf.margin", value: "entire" }], lineage: [] },
    },
    events: [],
  });
  records.operations.save_traits = async () => {
    seen.order.push("save");
    return ok({ specimen: { id: "sp-1" } });
  };
  queueing(records, seen);
  const keys = createContractDouble(keysContract);
  return moduleContext("workspace", { settings, runs, rules, records, keys });
}

describe("queue_sync", () => {
  it("capture queues the specimen once", async () => {
    const seen = { order: [] as string[], inputs: [] as unknown[] };
    const out = await captureSpecimen(captureHarness(seen), { opId: "op-1", dayLogId: "dl-1", photos: [{ ref: "r-1", organ: "leaf", size: { width: 1, height: 1 } }], sensitive: false });
    expect(out.status).toBe("ok");
    expect(seen.inputs).toEqual([{ opId: "op-1:q", specimenId: "sp-1" }]);
  });

  it("identify queues after the traits are saved", async () => {
    const seen = { order: [] as string[], inputs: [] as unknown[] };
    const out = await identifySpecimen(identifyHarness(seen), { opId: "op-1", specimenId: "sp-1" });
    expect(out.status).toBe("ok");
    expect(seen.order).toEqual(["save", "queue"]);
    expect(seen.inputs).toEqual([{ opId: "op-1:q", specimenId: "sp-1" }]);
  });

  it("a resolved tie queues and an unsaved one does not", async () => {
    const saved = { order: [] as string[], inputs: [] as unknown[] };
    const out = await resolveTie(resolveHarness(saved, "tied"), { opId: "op-1", specimenId: "sp-1" });
    expect(out.status).toBe("ok");
    expect(saved.inputs).toEqual([{ opId: "op-1:q", specimenId: "sp-1" }]);
    const bare = { order: [] as string[], inputs: [] as unknown[] };
    const refused = await resolveTie(resolveHarness(bare, "draft"), { opId: "op-2", specimenId: "sp-1" });
    expect(refused.status).toBe("error");
    expect(bare.inputs).toEqual([]);
  });

  it("confirm queues after the pin", async () => {
    const order: string[] = [];
    const rules = createContractDouble(rulesContract);
    rules.operations.suggestion_check = async () => ok({ admitted: true, agree: 1, total: 1 });
    const records = createContractDouble(recordsContract);
    records.operations.get_record = async () => ok({
      detail: {
        head: { id: "sp-1", ref: { dayLogId: "dl-1", createdAt: "2026-11-24T09:00:00.000Z", photoCount: 1 }, status: { identity: {}, flags: { state: "draft", sensitive: false } } },
        body: { photos: [], traits: [{ trait: "leaf.margin", value: "lobed" }], lineage: [] },
      },
      events: [],
    });
    records.operations.confirm_species = async () => ok({ specimen: { id: "sp-1" } });
    records.operations.queue_pending_sync = async (input) => {
      order.push("queue");
      return ok({ pending: 1, input });
    };
    const places = createContractDouble(placesContract);
    places.operations.place_specimen = async () => {
      order.push("pin");
      return ok({ cell: "cell", coarse: false });
    };
    const ctx = moduleContext("workspace", { rules, records, places });
    const out = await confirmRecord(ctx, { opId: "op-1", specimenId: "sp-1", taxonId: "tx-1", rank: "species" });
    expect(out.status).toBe("ok");
    expect(order).toEqual(["pin", "queue"]);
  });

  it("reject queues the specimen", async () => {
    const seen = { order: [] as string[], inputs: [] as unknown[] };
    const records = createContractDouble(recordsContract);
    records.operations.reject_with_note = async () => ok({ specimen: { id: "sp-1" }, note: "blurry" });
    queueing(records, seen);
    const out = await rejectRecord(moduleContext("workspace", { records }), { opId: "op-1", specimenId: "sp-1", note: "blurry" });
    expect(out.status).toBe("ok");
    expect(seen.inputs).toEqual([{ opId: "op-1:q", specimenId: "sp-1" }]);
  });

  it("a queue error is returned by the operation", async () => {
    const records = createContractDouble(recordsContract);
    records.operations.reject_with_note = async () => ok({ specimen: { id: "sp-1" }, note: "blurry" });
    records.operations.queue_pending_sync = async () => err(makeError({ class: "not_found", code: "records.not_found", userMessage: "Missing.", operatorDetail: "records.not_found: no record", retryable: false }));
    const out = await rejectRecord(moduleContext("workspace", { records }), { opId: "op-1", specimenId: "sp-1", note: "blurry" });
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.not_found");
  });
});
