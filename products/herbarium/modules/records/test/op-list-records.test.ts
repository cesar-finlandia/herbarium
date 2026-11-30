import { describe, expect, it } from "vitest";
import { createDayLog } from "../src/op-create-day-log.js";
import { listRecords } from "../src/op-list-records.js";
import { moduleContext } from "./support/context.js";

type Ctx = ReturnType<typeof moduleContext>;

let seq = 0;

async function dayLogId(ctx: Ctx): Promise<string> {
  seq += 1;
  const log = await createDayLog(ctx, { opId: `op-day-${seq}`, name: "Walk", day: "2026-11-24T09:00:00.000Z" });
  if (log.status !== "ok") throw new Error("expected the day-log to be created");
  return log.value.dayLog.id;
}

async function putSpecimen(ctx: Ctx, dayLog: string, createdAt: string, state: string): Promise<string> {
  seq += 1;
  const made = await ctx.db.insert("specimen", {
    day_log_id: dayLog,
    created_at: createdAt,
    photo_count: 0,
    state,
    sensitive: false,
    cloud_allowed: true,
    lane: "",
    name: "",
    rank: "",
    taxon_id: "",
    family: "",
    tie_resolved: false,
    tie_lane: "",
    reject_note: "",
    revision: 1,
    last_save_op: "",
    op_id: `op-specimen-${seq}`,
  });
  if (made.status !== "ok") throw new Error("expected the specimen to be stored");
  return made.value.id;
}

describe("listRecords", () => {
  it("records are filtered by day-log", async () => {
    const ctx = moduleContext("records");
    const first = await dayLogId(ctx);
    const second = await dayLogId(ctx);
    const one = await putSpecimen(ctx, first, "2026-11-20T09:00:00.000Z", "draft");
    await putSpecimen(ctx, second, "2026-11-21T09:00:00.000Z", "draft");
    const result = await listRecords(ctx, { dayLogId: first });
    if (result.status !== "ok") throw new Error("expected the records to be listed");
    expect(result.value.items.map((item) => item.id)).toEqual([one]);
  });

  it("records are filtered by state", async () => {
    const ctx = moduleContext("records");
    const id = await dayLogId(ctx);
    const confirmed = await putSpecimen(ctx, id, "2026-11-20T09:00:00.000Z", "confirmed");
    await putSpecimen(ctx, id, "2026-11-21T09:00:00.000Z", "draft");
    const result = await listRecords(ctx, { state: "confirmed" });
    if (result.status !== "ok") throw new Error("expected the records to be listed");
    expect(result.value.items.map((item) => item.id)).toEqual([confirmed]);
  });

  it("records are listed newest first", async () => {
    const ctx = moduleContext("records");
    const id = await dayLogId(ctx);
    const oldest = await putSpecimen(ctx, id, "2026-11-20T09:00:00.000Z", "draft");
    const newest = await putSpecimen(ctx, id, "2026-11-22T09:00:00.000Z", "draft");
    const middle = await putSpecimen(ctx, id, "2026-11-21T09:00:00.000Z", "draft");
    const result = await listRecords(ctx, {});
    if (result.status !== "ok") throw new Error("expected the records to be listed");
    expect(result.value.items.map((item) => item.id)).toEqual([newest, middle, oldest]);
  });

  it("paging follows the cursor", async () => {
    const ctx = moduleContext("records");
    const id = await dayLogId(ctx);
    await putSpecimen(ctx, id, "2026-11-20T09:00:00.000Z", "draft");
    await putSpecimen(ctx, id, "2026-11-21T09:00:00.000Z", "draft");
    await putSpecimen(ctx, id, "2026-11-22T09:00:00.000Z", "draft");
    const first = await listRecords(ctx, { limit: 2 });
    if (first.status !== "ok") throw new Error("expected the records to be listed");
    expect(first.value.items).toHaveLength(2);
    expect(first.value.nextCursor).toBe("2");
    const second = await listRecords(ctx, { cursor: first.value.nextCursor, limit: 2 });
    if (second.status !== "ok") throw new Error("expected the records to be listed");
    expect(second.value.items).toHaveLength(1);
    expect(second.value.nextCursor).toBe("");
  });
});
