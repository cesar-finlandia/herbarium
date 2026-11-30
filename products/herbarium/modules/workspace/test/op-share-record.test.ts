import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { err, makeError, ok } from "@fp/kernel";
import { contract as circleContract } from "../../circle/contract/index.js";
import { contract as recordsContract } from "../../records/contract/index.js";
import { shareRecord } from "../src/op-share-record.js";
import { moduleContext } from "./support/context.js";

const AT = "2026-11-24T09:00:00.000Z";
const TRAITS = [{ trait: "leaf.margin", value: "lobed" }];
const PHOTOS: Array<{
  organ: "leaf";
  size: { width: number; height: number };
  data: string;
}> = [{ organ: "leaf", size: { width: 1, height: 1 }, data: "aGVsbG8=" }];

const STATUS = {
  identity: { name: "Oak", rank: "species" },
  flags: { state: "draft", lane: "on_device", sensitive: false },
};

function harness(mode: "ok" | "sensitive" | "missing" | "storeDown" = "ok"): {
  ctx: ReturnType<typeof moduleContext>;
  published: unknown[];
} {
  const published: unknown[] = [];
  const records = createContractDouble(recordsContract);
  records.operations.get_record = async (input) => {
    if (mode === "missing" || (input as { specimenId: string }).specimenId !== "sp-1") {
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
    const sensitive = mode === "sensitive";
    return ok({
      detail: {
        head: {
          id: "sp-1",
          ref: { dayLogId: "dl-1", createdAt: AT, photoCount: 1 },
          status: { ...STATUS, flags: { ...STATUS.flags, sensitive } },
        },
        body: { photos: [], traits: TRAITS, lineage: [] },
      },
      events: [],
      keys: { record: "key-2", dayLog: "key-1" },
    });
  };
  records.operations.list_day_logs = async () =>
    ok({
      items: [{ id: "dl-1", label: { name: "Dawn walk" }, when: { day: AT, specimenCount: 1 } }],
      nextCursor: "",
      keys: [{ dayLogId: "dl-1", key: "key-1" }],
    });
  const circle = createContractDouble(circleContract);
  circle.operations.publish_record = async (input) => {
    published.push(input);
    if (mode === "storeDown") {
      return err(
        makeError({
          class: "upstream_unavailable",
          code: "circle.store_unavailable",
          userMessage: "The store is down.",
          operatorDetail: "circle.store_unavailable: dial timed out",
          retryable: true,
        }),
      );
    }
    return ok({ revision: 3, photos: (input as { photos: unknown[] }).photos.length });
  };
  return { ctx: moduleContext("workspace", { records, circle }), published };
}

describe("share_record", () => {
  it("the copy carries the day-log, the status, the traits and the photographs", async () => {
    const h = harness();
    const out = await shareRecord(h.ctx, {
      opId: "op-1",
      specimenId: "sp-1",
      photos: PHOTOS,
      licence: "All rights reserved",
    });
    expect(out).toEqual({ status: "ok", value: { recordKey: "key-2", revision: 3, photos: 1 } });
    expect(h.published).toEqual([
      {
        opId: "op-1",
        dayLog: { key: "key-1", label: { name: "Dawn walk" }, day: AT },
        record: { key: "key-2", status: STATUS },
        traits: TRAITS,
        photos: PHOTOS,
        licence: "All rights reserved",
      },
    ]);
  });

  it("a sensitive record is sent without photographs", async () => {
    const h = harness("sensitive");
    const out = await shareRecord(h.ctx, { opId: "op-1", specimenId: "sp-1", photos: PHOTOS });
    expect(out).toEqual({ status: "ok", value: { recordKey: "key-2", revision: 3, photos: 0 } });
    expect((h.published[0] as { photos: unknown[] }).photos).toEqual([]);
  });

  it("no licence is passed when the owner chose none", async () => {
    const h = harness();
    const out = await shareRecord(h.ctx, { opId: "op-1", specimenId: "sp-1", photos: PHOTOS });
    expect(out.status).toBe("ok");
    expect("licence" in (h.published[0] as Record<string, unknown>)).toBe(false);
  });

  it("an unknown record is not_found", async () => {
    const h = harness("missing");
    const out = await shareRecord(h.ctx, { opId: "op-1", specimenId: "sp-9", photos: PHOTOS });
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.not_found");
    expect(h.published).toEqual([]);
  });

  it("a store failure answers workspace.store_unavailable", async () => {
    const h = harness("storeDown");
    const out = await shareRecord(h.ctx, { opId: "op-1", specimenId: "sp-1", photos: PHOTOS });
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.store_unavailable");
    expect(out.error.class).toBe("upstream_unavailable");
  });
});
