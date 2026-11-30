import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { err, makeError, ok } from "@fp/kernel";
import { contract as placesContract } from "../../places/contract/index.js";
import { contract as recordsContract } from "../../records/contract/index.js";
import { captureSpecimen } from "../src/op-capture-specimen.js";
import { moduleContext } from "./support/context.js";

const head = {
  id: "sp-1",
  ref: { dayLogId: "dl-1", createdAt: "2026-11-24T09:00:00.000Z", photoCount: 2 },
  status: { identity: { name: "Oak", rank: "species" as const }, flags: { state: "draft" as const, lane: "on_device" as const, sensitive: true } },
};

const detail = {
  head,
  body: {
    photos: [
      { id: "ph-1", ref: "r-1", meta: { organ: "leaf" as const, size: { width: 1, height: 1 } } },
      { id: "ph-2", ref: "r-2", meta: { organ: "flower" as const, size: { width: 1, height: 1 } } },
    ],
    traits: [],
    lineage: [],
  },
};

function photo(ref: string, organ: "leaf" | "flower" = "leaf"): { ref: string; organ: "leaf" | "flower"; size: { width: number; height: number } } {
  return { ref, organ, size: { width: 1, height: 1 } };
}

describe("capture_specimen", () => {
  it("a capture creates a specimen with its photographs and organ tags", async () => {
    const records = createContractDouble(recordsContract);
    const seen: unknown[] = [];
    records.operations.add_specimen = async (input) => ok({ specimen: head });
    records.operations.attach_photo = async (input) => {
      seen.push(input);
      return ok({ photoId: `ph-${seen.length}`, photoCount: seen.length });
    };
    records.operations.get_record = async () => ok({ detail, events: [] });
    records.operations.queue_pending_sync = async () => ok({ pending: 1 });
    const ctx = moduleContext("workspace", { records });
    const out = await captureSpecimen(ctx, { opId: "op-1", dayLogId: "dl-1", photos: [photo("r-1"), photo("r-2", "flower")], sensitive: true });
    expect(out).toEqual({ status: "ok", value: { specimen: head, withheld: false } });
    expect(seen.length).toBe(2);
    expect((seen[1] as { photo: { organ: string } }).photo.organ).toBe("flower");
  });

  it("a point is stored as a cell and a sensitive one is reported as withheld", async () => {
    const records = createContractDouble(recordsContract);
    records.operations.add_specimen = async () => ok({ specimen: head });
    records.operations.attach_photo = async () => ok({ photoId: "ph-1", photoCount: 1 });
    records.operations.get_record = async () => ok({ detail, events: [] });
    records.operations.queue_pending_sync = async () => ok({ pending: 1 });
    const places = createContractDouble(placesContract);
    let pinned: unknown = null;
    places.operations.place_specimen = async (input) => {
      pinned = input;
      return ok({ cell: "wide-cell", coarse: true });
    };
    const ctx = moduleContext("workspace", { records, places });
    const out = await captureSpecimen(ctx, { opId: "op-1", dayLogId: "dl-1", photos: [photo("r-1")], sensitive: true, latE5: 1, lonE5: 1 });
    expect(out).toEqual({ status: "ok", value: { specimen: head, withheld: true } });
    expect((pinned as { state: string }).state).toBe("draft");
  });

  it("no photograph is refused", async () => {
    const ctx = moduleContext("workspace", {});
    const out = await captureSpecimen(ctx, { opId: "op-1", dayLogId: "dl-1", photos: [], sensitive: false });
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.rejected");
  });

  it("an unknown day-log is not_found", async () => {
    const records = createContractDouble(recordsContract);
    records.operations.add_specimen = async () => err(makeError({ class: "not_found", code: "records.not_found", userMessage: "The record does not exist for this account.", operatorDetail: "records.not_found: no day-log", retryable: false }));
    const ctx = moduleContext("workspace", { records });
    const out = await captureSpecimen(ctx, { opId: "op-1", dayLogId: "dl-9", photos: [photo("r-1")], sensitive: false });
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.not_found");
  });

  it("a capture queues the day-log sync for the stored specimen", async () => {
    const records = createContractDouble(recordsContract);
    records.operations.add_specimen = async () => ok({ specimen: head });
    records.operations.attach_photo = async () => ok({ photoId: "ph-1", photoCount: 1 });
    records.operations.get_record = async () => ok({ detail, events: [] });
    let queued: unknown = null;
    records.operations.queue_pending_sync = async (input) => {
      queued = input;
      return ok({ pending: 1 });
    };
    const ctx = moduleContext("workspace", { records });
    const out = await captureSpecimen(ctx, { opId: "op-9", dayLogId: "dl-1", photos: [photo("r-1")], sensitive: false });
    expect(out.status).toBe("ok");
    expect(queued).toEqual({ opId: "op-9:q", specimenId: "sp-1" });
  });

  it("seven photographs stop with the records refusal after six are stored", async () => {
    const records = createContractDouble(recordsContract);
    let stored = 0;
    records.operations.add_specimen = async () => ok({ specimen: head });
    records.operations.attach_photo = async () => {
      stored += 1;
      if (stored > 6) return err(makeError({ class: "validation", code: "records.rejected", userMessage: "Too many.", operatorDetail: "records.rejected: too many photos", retryable: false }));
      return ok({ photoId: `ph-${stored}`, photoCount: stored });
    };
    const ctx = moduleContext("workspace", { records });
    const photos = ["r-1", "r-2", "r-3", "r-4", "r-5", "r-6", "r-7"].map((ref) => photo(ref));
    const out = await captureSpecimen(ctx, { opId: "op-1", dayLogId: "dl-1", photos, sensitive: false });
    expect(stored).toBe(7);
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.rejected");
  });
});
