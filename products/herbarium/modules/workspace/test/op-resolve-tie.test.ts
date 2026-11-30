import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { err, makeError, ok } from "@fp/kernel";
import { contract as keysContract } from "../../keys/contract/index.js";
import { contract as recordsContract } from "../../records/contract/index.js";
import { contract as rulesContract } from "../../rules/contract/index.js";
import { contract as runsContract } from "../../runs/contract/index.js";
import { contract as settingsContract } from "../../settings/contract/index.js";
import { resolveTie } from "../src/op-resolve-tie.js";
import { moduleContext } from "./support/context.js";

const provenance = { via: { lane: "on_device" as const, model: "label" }, cost: { costMicros: 1, callId: "id-1" }, at: "2026-11-24T09:00:00.000Z" };
const cloudProvenance = { via: { lane: "in_cloud" as const, model: "label" }, cost: { costMicros: 1, callId: "id-2" }, at: "2026-11-24T09:00:00.000Z" };

const candA = { names: { taxonId: "tx-a", name: "Oak A", authority: "Auth" }, meta: { family: "Fagaceae" }, fit: { agree: 1, total: 2, unseen: [] as string[] } };
const candB = { names: { taxonId: "tx-b", name: "Beech B", authority: "Auth" }, meta: { family: "Fagaceae" }, fit: { agree: 1, total: 2, unseen: [] as string[] } };

function harness(over: {
  sensitive?: boolean;
  state?: "draft" | "tied" | "awaiting" | "confirmed" | "rejected";
  defaultLane?: "prefer_on_device" | "only_on_device" | "prefer_in_cloud" | "only_in_cloud";
  cloud?: boolean;
  offlineShape?: "real";
  actorDown?: boolean;
  capAllowed?: boolean;
  pauseCloud?: boolean;
  admit?: unknown[];
  sep?: (string | undefined)[];
  actorTexts?: string[];
  reasonerText?: string;
  verify?: { ok: boolean; failures: string[] };
} = {}): { ctx: ReturnType<typeof moduleContext>; actor: string[]; reasons: string[]; calls: string[]; seps: () => number; saved: unknown[]; finished: string[] } {
  const actor: string[] = [];
  const reasons: string[] = [];
  const calls: string[] = [];
  const saved: unknown[] = [];
  const finished: string[] = [];
  let sepCalls = 0;
  const settings = createContractDouble(settingsContract);
  settings.operations.get_settings = async () => ok({ settings: { lanes: { defaultLane: over.defaultLane ?? "prefer_on_device", forestMode: false }, limits: { dailyCloudCap: 10, retentionDays: 30 }, sensitiveDefault: false } });
  settings.operations.operator_flags = async () => ok({ pauseCloud: over.pauseCloud ?? false, degradedBanner: false });
  const runs = createContractDouble(runsContract);
  runs.operations.probe_capabilities = async () => ok({ onDevice: "available" as const, cloud: over.cloud ?? true });
  runs.operations.cap_check = async () => ok({ remaining: over.capAllowed === false ? 0 : 5, allowed: over.capAllowed !== false });
  runs.operations.lane_decision = async (input) => {
    const i = input as { sensitive: boolean; mode: string; tie: boolean; online: boolean; capReached: boolean };
    if (i.sensitive) return ok({ lane: "on_device" as const, reason: "sensitive_lock" as const, queued: false });
    if (i.mode === "only_on_device") return ok({ lane: "on_device" as const, reason: "forest_mode" as const, queued: false });
    // Amended DP-WORKSPACE-01 (C-011 §2): mirror the production lane answers so
    // the repair path under test matches the browser: prefer_on_device falls
    // through to the on-device default, prefer_in_cloud answers on_device when
    // the cloud is unreachable.
    if (
      over.offlineShape === "real" &&
      !i.online &&
      i.mode !== "only_in_cloud"
    )
      return ok({ lane: "on_device" as const, reason: "offline" as const, queued: false });
    if (
      over.offlineShape === "real" &&
      i.mode === "prefer_on_device" &&
      i.capReached &&
      !i.tie
    )
      return ok({ lane: "on_device" as const, reason: "device_default" as const, queued: false });
    if (
      over.offlineShape === "real" &&
      i.mode === "prefer_in_cloud" &&
      i.capReached &&
      !i.tie
    )
      return ok({ lane: "on_device" as const, reason: "cap_reached" as const, queued: false });
    if (!i.online) return ok({ reason: "offline" as const, queued: true });
    if (i.capReached) return ok({ reason: "cap_reached" as const, queued: false });
    if (i.tie) return ok({ lane: "in_cloud" as const, reason: "tie_escalation" as const, queued: false });
    return ok({ lane: "on_device" as const, reason: "device_default" as const, queued: false });
  };
  runs.operations.start_run = async () => ok({ runId: "run-1", budgetCalls: 10 });
  let n = 0;
  runs.operations.record_call = async (input) => {
    const i = input as { role: string; lane: string };
    reasons.push(i.role);
    calls.push(`${i.role}@${i.lane}`);
    if (i.role === "actor") {
      if (over.actorDown === true) {
        return err(
          makeError({
            class: "upstream_unavailable",
            code: "runs.model_unavailable",
            userMessage: "The on-device model is not available here.",
            operatorDetail: "runs.model_unavailable: test double",
            retryable: true,
          }),
        );
      }
      const text = over.actorTexts?.[actor.length] ?? '{"traits":[]}';
      actor.push(text);
      n += 1;
      return ok({ text, provenance });
    }
    n += 1;
    return ok({ text: over.reasonerText ?? '{"verdict":"","citations":[]}', provenance: cloudProvenance });
  };
  runs.operations.finish_run = async (input) => {
    finished.push((input as { outcome: string }).outcome);
    return ok({ run: { id: "run-1", run: { startedAt: "2026-11-24T09:00:00.000Z", lane: "on_device" as const, outcome: "x" }, tally: { calls: 1, costMicros: 1 } } });
  };
  const rules = createContractDouble(rulesContract);
  let a = 0;
  const admitSeq = over.admit ?? [{ rank: "genus", taxonId: "tx-g", candidates: [candA, candB], tie: true }];
  rules.operations.admit_rank = async () => ok(admitSeq[Math.min(a++, admitSeq.length - 1)]);
  rules.operations.next_separating_trait = async () => {
    sepCalls += 1;
    const trait = over.sep?.[sepCalls - 1] ?? "leaf.margin";
    const out: { trait?: string } = {};
    if (trait !== undefined) out.trait = trait;
    return ok(out);
  };
  rules.operations.verify_citation = async () => ok(over.verify ?? { ok: true, failures: [] });
  rules.operations.compose_plate = async () => ok({ differing: [{ trait: "leaf.margin", values: { a: "lobed", b: "serrate" }, section: "s1" }], citations: [] });
  const keys = createContractDouble(keysContract);
  keys.operations.rule_sections = async (input) => ok({ traits: [], cites: [{ packId: "p1", section: "s1", quote: `quote for ${(input as { taxonId: string }).taxonId}` }] });
  const records = createContractDouble(recordsContract);
  records.operations.get_record = async () => ok({
    detail: {
      head: { id: "sp-1", ref: { dayLogId: "dl-1", createdAt: "2026-11-24T09:00:00.000Z", photoCount: 1 }, status: { identity: {}, flags: { state: over.state ?? "tied", sensitive: over.sensitive ?? false } } },
      body: { photos: [{ id: "ph-1", ref: "r-1", meta: { organ: "leaf" as const, size: { width: 1, height: 1 } } }], traits: [{ trait: "leaf.margin", value: "entire" }], lineage: [] },
    },
    events: [],
  });
  records.operations.save_traits = async (input) => {
    saved.push(input);
    return ok({ specimen: { id: "sp-1" } });
  };
  return { ctx: moduleContext("workspace", { settings, runs, rules, keys, records }), actor, reasons, calls, seps: () => sepCalls, saved, finished };
}

describe("resolve_tie", () => {
  it("one repair round resolves a tie on the device", async () => {
    const h = harness({
      admit: [
        { rank: "genus", taxonId: "tx-g", candidates: [candA, candB], tie: true },
        { rank: "genus", taxonId: "tx-g", candidates: [candA, candB], tie: true },
        { rank: "species", taxonId: "tx-a", candidates: [{ ...candA, fit: { agree: 2, total: 2, unseen: [] as string[] } }], tie: false },
      ],
      actorTexts: ['{"traits":[{"trait":"leaf.margin","value":"lobed"}]}'],
    });
    const out = await resolveTie(h.ctx, { opId: "op-1", specimenId: "sp-1" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.verdict).toBe("The traits now point to Oak A.");
    expect(out.value.citations).toEqual([]);
    expect(out.value.plate).toEqual([]);
    expect(out.value.queued).toBe(false);
    expect((h.saved[0] as { tie: boolean }).tie).toBe(false);
    expect(h.reasons).not.toContain("reasoner");
  });

  it("a tie that survives repair is escalated to the cloud and returns a cited verdict and a plate", async () => {
    const h = harness({
      defaultLane: "prefer_in_cloud",
      actorTexts: ['{"traits":[]}', '{"traits":[]}'],
      reasonerText: '{"decision":"A","verdict":"Oak A wins.","citations":[{"packId":"p1","section":"s1","quote":"quote for tx-a"},{"packId":"p1","section":"s2","quote":"quote for tx-b"}]}',
    });
    const out = await resolveTie(h.ctx, { opId: "op-1", specimenId: "sp-1" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.verdict).toBe("Oak A wins.");
    expect(out.value.citations.length).toBe(2);
    expect(out.value.plate).toEqual([{ trait: "leaf.margin", values: { a: "lobed", b: "serrate" }, section: "s1" }]);
    expect(out.value.queued).toBe(false);
    expect((h.saved[h.saved.length - 1] as { tie: boolean }).tie).toBe(false);
  });

  it("a sensitive specimen is never escalated and the verdict says so", async () => {
    const h = harness({ sensitive: true, defaultLane: "prefer_in_cloud", actorTexts: ['{"traits":[]}', '{"traits":[]}'] });
    const out = await resolveTie(h.ctx, { opId: "op-1", specimenId: "sp-1" });
    expect(out).toEqual({ status: "ok", value: { verdict: "This specimen is sensitive, so the cloud is never asked. Confirm it at the rank the traits support.", citations: [], plate: [], queued: false, provenance } });
    expect(h.reasons).not.toContain("reasoner");
  });

  it("an offline tie is queued with the named state", async () => {
    const h = harness({ defaultLane: "prefer_in_cloud", cloud: false, actorTexts: ['{"traits":[]}', '{"traits":[]}'] });
    const out = await resolveTie(h.ctx, { opId: "op-1", specimenId: "sp-1" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.verdict).toBe("Cloud unavailable: this tie is queued until the cloud is reachable.");
    expect(out.value.queued).toBe(true);
    expect((h.saved[h.saved.length - 1] as { tie: boolean }).tie).toBe(true);
  });

  it("offline under the production lane shape repairs on device, then queues (C-011 §2)", async () => {
    const h = harness({ defaultLane: "prefer_in_cloud", cloud: false, offlineShape: "real", actorTexts: ['{"traits":[]}'] });
    const out = await resolveTie(h.ctx, { opId: "op-1", specimenId: "sp-1" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.verdict).toBe("Cloud unavailable: this tie is queued until the cloud is reachable.");
    expect(out.value.queued).toBe(true);
    expect(h.calls).toContain("actor@on_device");
    expect(h.calls.every((c) => !c.endsWith("@in_cloud"))).toBe(true);
    expect(h.reasons).not.toContain("reasoner");
  });

  it("offline with a working on-device actor settles the tie with no cloud call (C-011 §2)", async () => {
    const tie = { rank: "genus", taxonId: "tx-g", candidates: [candA, candB], tie: true };
    const single = { rank: "species", taxonId: "tx-a", candidates: [candA], tie: false };
    const h = harness({
      cloud: false,
      offlineShape: "real",
      admit: [tie, tie, single],
      actorTexts: ['{"traits":[{"trait":"leaf.margin","value":"lobed"}]}'],
    });
    const out = await resolveTie(h.ctx, { opId: "op-1", specimenId: "sp-1" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.verdict).toBe("The traits now point to Oak A.");
    expect(out.value.queued).toBe(false);
    expect(h.calls).toContain("actor@on_device");
    expect(h.calls.every((c) => !c.endsWith("@in_cloud"))).toBe(true);
    expect(h.reasons).not.toContain("reasoner");
  });

  it("a reached cap still runs the repair, then answers the cap sentence (prefer_on_device, C-011 §2)", async () => {
    const h = harness({
      defaultLane: "prefer_on_device",
      capAllowed: false,
      offlineShape: "real",
      actorTexts: ['{"traits":[]}', '{"traits":[]}'],
    });
    const out = await resolveTie(h.ctx, { opId: "op-1", specimenId: "sp-1" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.verdict).toBe("Daily cap reached: confirm at the rank the traits support or raise the cap in the settings.");
    expect(out.value.queued).toBe(false);
    expect(h.calls).toContain("actor@on_device");
    expect(h.reasons).not.toContain("reasoner");
  });

  it("a reached cap still runs the repair, then answers the cap sentence (prefer_in_cloud, C-011 §2)", async () => {
    const h = harness({
      defaultLane: "prefer_in_cloud",
      capAllowed: false,
      offlineShape: "real",
      actorTexts: ['{"traits":[]}', '{"traits":[]}'],
    });
    const out = await resolveTie(h.ctx, { opId: "op-1", specimenId: "sp-1" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.verdict).toBe("Daily cap reached: confirm at the rank the traits support or raise the cap in the settings.");
    expect(out.value.queued).toBe(false);
    expect(h.calls).toContain("actor@on_device");
    expect(h.reasons).not.toContain("reasoner");
  });

  it("offline with no model queues without error or cloud call (prefer_on_device, C-011 §2)", async () => {
    const h = harness({ defaultLane: "prefer_on_device", cloud: false, offlineShape: "real", actorDown: true });
    const out = await resolveTie(h.ctx, { opId: "op-1", specimenId: "sp-1" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.verdict).toBe("Cloud unavailable: this tie is queued until the cloud is reachable.");
    expect(out.value.queued).toBe(true);
    expect(h.calls).toEqual(["actor@on_device"]);
    expect(h.reasons).not.toContain("reasoner");
  });

  it("offline with no model queues without error or cloud call (prefer_in_cloud, C-011 §2)", async () => {
    const h = harness({ defaultLane: "prefer_in_cloud", cloud: false, offlineShape: "real", actorDown: true });
    const out = await resolveTie(h.ctx, { opId: "op-1", specimenId: "sp-1" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.verdict).toBe("Cloud unavailable: this tie is queued until the cloud is reachable.");
    expect(out.value.queued).toBe(true);
    expect(h.calls).toEqual(["actor@on_device"]);
    expect(h.reasons).not.toContain("reasoner");
  });

  it("a reached cap returns the cap verdict and no call", async () => {
    const h = harness({ defaultLane: "prefer_in_cloud", capAllowed: false, actorTexts: ['{"traits":[]}', '{"traits":[]}'] });
    const out = await resolveTie(h.ctx, { opId: "op-1", specimenId: "sp-1" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.verdict).toBe("Daily cap reached: confirm at the rank the traits support or raise the cap in the settings.");
    expect(h.reasons).not.toContain("reasoner");
  });

  it("a cloud answer with fewer than two real sections is refused and nothing is resolved", async () => {
    const h = harness({
      defaultLane: "prefer_in_cloud",
      actorTexts: ['{"traits":[]}', '{"traits":[]}'],
      reasonerText: '{"verdict":"Oak A wins.","citations":[{"packId":"p1","section":"s1","quote":"only one"}]}',
      verify: { ok: false, failures: ["at least two sections are required"] },
    });
    const out = await resolveTie(h.ctx, { opId: "op-1", specimenId: "sp-1" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.verdict).toBe("The cloud answer was refused: at least two sections are required.");
    expect(out.value.citations).toEqual([]);
    expect(out.value.plate).toEqual([]);
    expect((h.saved[h.saved.length - 1] as { tie: boolean }).tie).toBe(true);
  });

  it("an undecided cited answer keeps the tie and shows its citations", async () => {
    const h = harness({
      defaultLane: "prefer_in_cloud",
      actorTexts: ['{"traits":[]}', '{"traits":[]}'],
      reasonerText: '{"decision":"undecided","verdict":"The traits fit both.","citations":[{"packId":"p1","section":"s1","quote":"quote for tx-a"},{"packId":"p1","section":"s2","quote":"quote for tx-b"}]}',
    });
    const out = await resolveTie(h.ctx, { opId: "op-1", specimenId: "sp-1" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.verdict).toBe("The traits fit both.");
    expect(out.value.citations.length).toBe(2);
    expect(out.value.queued).toBe(false);
    expect((h.saved[h.saved.length - 1] as { tie: boolean }).tie).toBe(true);
  });

  it("an answer without a decision keeps the tie", async () => {
    const h = harness({
      defaultLane: "prefer_in_cloud",
      actorTexts: ['{"traits":[]}', '{"traits":[]}'],
      reasonerText: '{"verdict":"Oak A wins.","citations":[{"packId":"p1","section":"s1","quote":"quote for tx-a"},{"packId":"p1","section":"s2","quote":"quote for tx-b"}]}',
    });
    const out = await resolveTie(h.ctx, { opId: "op-1", specimenId: "sp-1" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect((h.saved[h.saved.length - 1] as { tie: boolean }).tie).toBe(true);
  });

  it("a record that is not tied is refused", async () => {
    const h = harness({ state: "draft" });
    const out = await resolveTie(h.ctx, { opId: "op-1", specimenId: "sp-1" });
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.rejected");
  });

  it("at most the configured number of repair rounds are made", async () => {
    const h = harness({ actorTexts: ['{"traits":[]}', '{"traits":[]}', '{"traits":[]}'], sep: ["leaf.margin", "leaf.shape", "leaf.margin"] });
    await resolveTie(h.ctx, { opId: "op-1", specimenId: "sp-1" });
    expect(h.actor.length).toBeLessThanOrEqual(2);
    expect(h.seps()).toBeLessThanOrEqual(2);
  });

  it("a trait no photograph shows is not asked about and the tie stays", async () => {
    const h = harness({ cloud: false, sep: ["flower.petal_count"] });
    const out = await resolveTie(h.ctx, { opId: "op-1", specimenId: "sp-1" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(h.actor).toEqual([]);
    expect(h.seps()).toBe(1);
    expect(out.value.queued).toBe(true);
    expect((h.saved[h.saved.length - 1] as { tie: boolean }).tie).toBe(true);
  });

  it("an unseen answer leaves the tie", async () => {
    const h = harness({
      cloud: false,
      offlineShape: "real",
      actorTexts: ['{"traits":[{"trait":"leaf.margin","value":"unseen"}]}', '{"traits":[]}'],
    });
    const out = await resolveTie(h.ctx, { opId: "op-1", specimenId: "sp-1" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(h.actor.length).toBeGreaterThan(0);
    expect(out.value.queued).toBe(true);
    expect((h.saved[h.saved.length - 1] as { tie: boolean }).tie).toBe(true);
    expect((h.saved[h.saved.length - 1] as { traits: { trait: string; value: string }[] }).traits).toEqual([{ trait: "leaf.margin", value: "entire" }]);
  });
});
