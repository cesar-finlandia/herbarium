import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { err, makeError, ok } from "@fp/kernel";
import { contract as recordsContract } from "../../records/contract/index.js";
import { contract as rulesContract } from "../../rules/contract/index.js";
import { contract as runsContract } from "../../runs/contract/index.js";
import { contract as settingsContract } from "../../settings/contract/index.js";
import { identifySpecimen } from "../src/op-identify-specimen.js";
import { moduleContext } from "./support/context.js";

const provenance = { via: { lane: "on_device" as const, model: "label" }, cost: { costMicros: 1, callId: "id-1" }, at: "2026-11-24T09:00:00.000Z" };

const candidate = { names: { taxonId: "tx-1", name: "Oak", authority: "Auth" }, meta: { family: "Fagaceae" }, fit: { agree: 1, total: 1, unseen: [] as string[] } };

function detail(sensitive: boolean, photos: { id: string; ref: string; organ: "leaf" | "flower" }[] = [{ id: "ph-1", ref: "r-1", organ: "leaf" }, { id: "ph-2", ref: "r-2", organ: "flower" }], stored?: { traits: { trait: string; value: string }[]; state: string }): unknown {
  return {
    head: { id: "sp-1", ref: { dayLogId: "dl-1", createdAt: "2026-11-24T09:00:00.000Z", photoCount: photos.length }, status: { identity: {}, flags: { state: stored?.state ?? "draft", sensitive } } },
    body: { photos: photos.map((p) => ({ id: p.id, ref: p.ref, meta: { organ: p.organ, size: { width: 1, height: 1 } } })), traits: stored?.traits ?? [], lineage: [] },
  };
}

const candidate2 = { names: { taxonId: "tx-2", name: "Caltha", authority: "Auth" }, meta: { family: "Ranunculaceae" }, fit: { agree: 1, total: 1, unseen: [] as string[] } };

function harness(over: { sensitive?: boolean; photos?: { id: string; ref: string; organ: "leaf" | "flower" }[]; defaultLane?: "prefer_on_device" | "only_on_device" | "prefer_in_cloud" | "only_in_cloud"; forestMode?: boolean; cloud?: boolean; texts?: string[]; admit?: unknown; separate?: { trait?: string } | { errorClass: string; errorCode: string }; stored?: { traits: { trait: string; value: string }[]; state: string } } = {}): { ctx: ReturnType<typeof moduleContext>; calls: { lane: string }[]; saved: unknown[]; finished: string[]; separateCalls: unknown[]; started: string[] } {
  const calls: { lane: string }[] = [];
  const saved: unknown[] = [];
  const finished: string[] = [];
  const separateCalls: unknown[] = [];
  const started: string[] = [];
  const settings = createContractDouble(settingsContract);
  settings.operations.get_settings = async () => ok({ settings: { lanes: { defaultLane: over.defaultLane ?? "prefer_on_device", forestMode: over.forestMode ?? false }, limits: { dailyCloudCap: 10, retentionDays: 30 }, sensitiveDefault: false } });
  settings.operations.operator_flags = async () => ok({ pauseCloud: false, degradedBanner: false });
  const runs = createContractDouble(runsContract);
  runs.operations.probe_capabilities = async () => ok({ onDevice: "available" as const, cloud: over.cloud ?? true });
  runs.operations.cap_check = async () => ok({ remaining: 5, allowed: true });
  runs.operations.lane_decision = async (input) => {
    const i = input as { sensitive: boolean; mode: string };
    if (i.sensitive) return ok({ lane: "on_device" as const, reason: "sensitive_lock" as const, queued: false });
    if ((over.cloud ?? true) === false) return ok({ reason: "offline" as const, queued: true });
    if (i.mode === "only_on_device") return ok({ lane: "on_device" as const, reason: "forest_mode" as const, queued: false });
    return ok({ lane: i.mode === "prefer_in_cloud" ? ("in_cloud" as const) : ("on_device" as const), reason: "device_default" as const, queued: false });
  };
  runs.operations.start_run = async () => {
    started.push("run-1");
    return ok({ runId: "run-1", budgetCalls: 10 });
  };
  let n = 0;
  runs.operations.record_call = async (input) => {
    const i = input as { lane: "on_device" | "in_cloud" };
    calls.push({ lane: i.lane });
    const text = over.texts?.[n] ?? '{"traits":[]}';
    n += 1;
    return ok({ text, provenance });
  };
  runs.operations.finish_run = async (input) => {
    finished.push((input as { outcome: string }).outcome);
    return ok({ run: { id: "run-1", run: { startedAt: "2026-11-24T09:00:00.000Z", lane: "on_device" as const, outcome: "x" }, tally: { calls: 1, costMicros: 1 } } });
  };
  const rules = createContractDouble(rulesContract);
  rules.operations.admit_rank = async () => ok(over.admit ?? { candidates: [], tie: false });
  rules.operations.next_separating_trait = async (input) => {
    separateCalls.push(input);
    const separate = over.separate;
    if (separate !== undefined && "errorClass" in separate)
      return err(makeError({ class: separate.errorClass as "upstream_unavailable", code: separate.errorCode, userMessage: "the rules engine failed", operatorDetail: "test rules failure", retryable: true }));
    return ok("trait" in (separate ?? {}) ? { trait: (separate as { trait?: string }).trait } : {});
  };
  const records = createContractDouble(recordsContract);
  records.operations.get_record = async () => ok(over.stored === undefined ? { detail: detail(over.sensitive ?? false, over.photos), events: [] } : { detail: detail(over.sensitive ?? false, over.photos, over.stored), events: [], provenance });
  records.operations.save_traits = async (input) => {
    saved.push(input);
    return ok({ specimen: (detail(false) as { head: unknown }).head });
  };
  return { ctx: moduleContext("workspace", { settings, runs, rules, records }), calls, saved, finished, separateCalls, started };
}

describe("identify_specimen", () => {
  it("an on-device extraction saves traits and admits a species", async () => {
    const h = harness({ texts: ['{"traits":[{"trait":"leaf.margin","value":"serrate"}]}', '{"traits":[{"trait":"flower.colour","value":"yellow"}]}'], admit: { rank: "species", taxonId: "tx-1", candidates: [candidate], tie: false } });
    const out = await identifySpecimen(h.ctx, { opId: "op-1", specimenId: "sp-1" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.candidates).toEqual([candidate]);
    expect(out.value.rank).toBe("species");
    expect(out.value.tie).toBe(false);
    expect(h.saved.length).toBe(1);
    expect((h.saved[0] as { traits: { trait: string }[] }).traits.map((t) => t.trait).sort()).toEqual(["flower.colour", "leaf.margin"]);
    expect(h.finished).toEqual(["species:tx-1"]);
  });

  it("the lane of every call is on_device in the default mode", async () => {
    const h = harness({ texts: ['{"traits":[{"trait":"leaf.margin","value":"serrate"}]}', '{"traits":[]}'] });
    await identifySpecimen(h.ctx, { opId: "op-1", specimenId: "sp-1" });
    expect(h.calls.length).toBe(2);
    expect(h.calls.every((c) => c.lane === "on_device")).toBe(true);
  });

  it("a sensitive specimen never uses the cloud even in prefer_in_cloud mode", async () => {
    const h = harness({ sensitive: true, defaultLane: "prefer_in_cloud", texts: ['{"traits":[{"trait":"leaf.margin","value":"serrate"}]}', '{"traits":[]}'] });
    await identifySpecimen(h.ctx, { opId: "op-1", specimenId: "sp-1" });
    expect(h.calls.length).toBe(2);
    expect(h.calls.every((c) => c.lane === "on_device")).toBe(true);
  });

  it("forest mode keeps every call on the device", async () => {
    const h = harness({ forestMode: true, defaultLane: "prefer_in_cloud", texts: ['{"traits":[{"trait":"leaf.margin","value":"serrate"}]}', '{"traits":[]}'] });
    await identifySpecimen(h.ctx, { opId: "op-1", specimenId: "sp-1" });
    expect(h.calls.length).toBe(2);
    expect(h.calls.every((c) => c.lane === "on_device")).toBe(true);
  });

  it("traits that admit only a genus save a tied record", async () => {
    const h = harness({ texts: ['{"traits":[{"trait":"leaf.margin","value":"serrate"}]}', '{"traits":[]}'], admit: { rank: "genus", taxonId: "tx-g", candidates: [candidate], tie: true } });
    const out = await identifySpecimen(h.ctx, { opId: "op-1", specimenId: "sp-1" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.tie).toBe(true);
    expect(out.value.rank).toBe("genus");
    expect((h.saved[0] as { tie: boolean }).tie).toBe(true);
  });

  it("an answer that is not JSON gives no traits and nothing is saved", async () => {
    const h = harness({ texts: ["not json at all", "still not json"] });
    const out = await identifySpecimen(h.ctx, { opId: "op-1", specimenId: "sp-1" });
    expect(out).toEqual({ status: "ok", value: { candidates: [], tie: false, provenance } });
    expect(h.saved.length).toBe(0);
    expect(h.finished).toEqual(["none:"]);
  });

  it("a specimen without photographs is refused", async () => {
    const h = harness({ photos: [] });
    const out = await identifySpecimen(h.ctx, { opId: "op-1", specimenId: "sp-1" });
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.rejected");
  });

  it("a tied pair surfaces the separating trait (CCR-037 step 7)", async () => {
    const h = harness({ texts: ['{"traits":[{"trait":"leaf.margin","value":"serrate"}]}', '{"traits":[]}'], admit: { rank: "genus", taxonId: "tx-g", candidates: [candidate, candidate2], tie: true }, separate: { trait: "flower.petal_count" } });
    const out = await identifySpecimen(h.ctx, { opId: "op-1", specimenId: "sp-1" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(h.separateCalls).toEqual([{ candidateIds: ["tx-1", "tx-2"] }]);
    expect(out.value.separatingTrait).toBe("flower.petal_count");
  });

  it("a tied pair with no separating trait leaves the field out", async () => {
    const h = harness({ texts: ['{"traits":[{"trait":"leaf.margin","value":"serrate"}]}', '{"traits":[]}'], admit: { rank: "genus", taxonId: "tx-g", candidates: [candidate, candidate2], tie: true }, separate: {} });
    const out = await identifySpecimen(h.ctx, { opId: "op-1", specimenId: "sp-1" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(h.separateCalls.length).toBe(1);
    expect("separatingTrait" in out.value).toBe(false);
  });

  it("a rank above species with two candidates asks for the separating trait", async () => {
    const h = harness({ texts: ['{"traits":[{"trait":"leaf.margin","value":"serrate"}]}', '{"traits":[]}'], admit: { rank: "family", candidates: [candidate, candidate2], tie: false }, separate: { trait: "leaf.margin" } });
    const out = await identifySpecimen(h.ctx, { opId: "op-1", specimenId: "sp-1" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(h.separateCalls.length).toBe(1);
    expect(out.value.separatingTrait).toBe("leaf.margin");
  });

  it("a settled species never asks for a separating trait", async () => {
    const h = harness({ texts: ['{"traits":[{"trait":"leaf.margin","value":"serrate"}]}', '{"traits":[]}'], admit: { rank: "species", taxonId: "tx-1", candidates: [candidate], tie: false }, separate: { trait: "flower.petal_count" } });
    const out = await identifySpecimen(h.ctx, { opId: "op-1", specimenId: "sp-1" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(h.separateCalls).toEqual([]);
    expect("separatingTrait" in out.value).toBe(false);
  });

  it("a separating-trait error is mapped as a downstream error", async () => {
    const h = harness({ texts: ['{"traits":[{"trait":"leaf.margin","value":"serrate"}]}', '{"traits":[]}'], admit: { rank: "genus", taxonId: "tx-g", candidates: [candidate, candidate2], tie: true }, separate: { errorClass: "upstream_unavailable", errorCode: "rules.unavailable" } });
    const out = await identifySpecimen(h.ctx, { opId: "op-1", specimenId: "sp-1" });
    expect(out.status).toBe("error");
  });

  it("a missing lane (only_in_cloud and offline) finishes the run as failed and returns the named state", async () => {
    const h = harness({ defaultLane: "only_in_cloud", cloud: false });
    const out = await identifySpecimen(h.ctx, { opId: "op-1", specimenId: "sp-1" });
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.rejected");
    expect(out.error.operatorDetail).toContain("Cloud unavailable");
    expect(h.finished).toEqual(["failed"]);
  });

  it("a record with a stored reading starts no run and calls no model", async () => {
    const h = harness({ stored: { traits: [{ trait: "leaf.margin", value: "serrate" }], state: "tied" }, admit: { rank: "genus", taxonId: "tx-g", candidates: [candidate, candidate2], tie: true } });
    const out = await identifySpecimen(h.ctx, { opId: "op-1", specimenId: "sp-1" });
    expect(out.status).toBe("ok");
    expect(h.started).toEqual([]);
    expect(h.calls).toEqual([]);
    expect(h.saved).toEqual([]);
    expect(h.finished).toEqual([]);
  });

  it("the stored reading keeps its provenance and its tie", async () => {
    const h = harness({ stored: { traits: [{ trait: "leaf.margin", value: "serrate" }], state: "tied" }, admit: { rank: "genus", taxonId: "tx-g", candidates: [candidate, candidate2], tie: true }, separate: { trait: "flower.petal_count" } });
    const out = await identifySpecimen(h.ctx, { opId: "op-1", specimenId: "sp-1" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.provenance).toEqual(provenance);
    expect(out.value.tie).toBe(true);
    expect(out.value.rank).toBe("genus");
    expect(out.value.separatingTrait).toBe("flower.petal_count");
  });

  it("a confirmed record is answered and not changed", async () => {
    const h = harness({ stored: { traits: [{ trait: "leaf.margin", value: "serrate" }], state: "confirmed" }, admit: { rank: "species", taxonId: "tx-1", candidates: [candidate], tie: false } });
    const out = await identifySpecimen(h.ctx, { opId: "op-1", specimenId: "sp-1" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.tie).toBe(false);
    expect(out.value.rank).toBe("species");
    expect(h.saved).toEqual([]);
    expect(h.calls).toEqual([]);
    expect(h.finished).toEqual([]);
  });
});
