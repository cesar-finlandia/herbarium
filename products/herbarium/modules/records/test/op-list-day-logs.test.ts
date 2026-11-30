import { describe, expect, it } from "vitest";
import { createDayLog } from "../src/op-create-day-log.js";
import { listDayLogs } from "../src/op-list-day-logs.js";
import { moduleContext } from "./support/context.js";

describe("listDayLogs", () => {
  it("an empty account lists nothing", async () => {
    expect(await listDayLogs(moduleContext("records"), {})).toEqual({ status: "ok", value: { items: [], nextCursor: "", keys: [] } });
  });

  it("day-logs are listed newest day first", async () => {
    const ctx = moduleContext("records");
    await createDayLog(ctx, { opId: "op-1", name: "Older", day: "2026-11-22T09:00:00.000Z" });
    await createDayLog(ctx, { opId: "op-2", name: "Newer", day: "2026-11-24T09:00:00.000Z" });
    const result = await listDayLogs(ctx, {});
    if (result.status !== "ok") throw new Error("expected the list to succeed");
    expect(result.value.items.map((item) => item.label.name)).toEqual(["Newer", "Older"]);
    expect(result.value.nextCursor).toBe("");
  });

  it("a limit of 1 gives a cursor and the next page", async () => {
    const ctx = moduleContext("records");
    await createDayLog(ctx, { opId: "op-1", name: "Older", day: "2026-11-22T09:00:00.000Z" });
    await createDayLog(ctx, { opId: "op-2", name: "Newer", day: "2026-11-24T09:00:00.000Z" });
    const first = await listDayLogs(ctx, { limit: 1 });
    if (first.status !== "ok") throw new Error("expected the first page to succeed");
    expect(first.value.items.map((item) => item.label.name)).toEqual(["Newer"]);
    expect(first.value.nextCursor).toBe("1");
    const second = await listDayLogs(ctx, { cursor: first.value.nextCursor, limit: 1 });
    if (second.status !== "ok") throw new Error("expected the second page to succeed");
    expect(second.value.items.map((item) => item.label.name)).toEqual(["Older"]);
    expect(second.value.nextCursor).toBe("");
  });

  it("each listed day-log has one key, the same on every read", async () => {
    const ctx = moduleContext("records");
    await createDayLog(ctx, { opId: "op-1", name: "Older", day: "2026-11-22T09:00:00.000Z" });
    await createDayLog(ctx, { opId: "op-2", name: "Newer", day: "2026-11-24T09:00:00.000Z" });
    const first = await listDayLogs(ctx, {});
    const second = await listDayLogs(ctx, {});
    expect(second).toEqual(first);
    if (first.status !== "ok") throw new Error("expected the list to succeed");
    const keys = first.value.keys ?? [];
    expect(keys.map((entry) => entry.dayLogId)).toEqual(first.value.items.map((item) => item.id));
    for (const entry of keys) expect(entry.key).toMatch(/^[0-9a-f-]{36}$/);
  });
});
