import { describe, expect, it } from "vitest";
import type { ModuleContext } from "@fp/contract";
import { activityTimeline } from "../src/op-activity-timeline.js";
import { moduleContext, withPrincipal } from "./support/context.js";

async function seed(ctx: ModuleContext, entity: string, row: Record<string, unknown>): Promise<string> {
  const made = await ctx.db.insert(entity, row);
  if (made.status !== "ok") throw new Error("expected an insert");
  return made.value.id;
}

function owner(ctx: ModuleContext): ModuleContext {
  return withPrincipal(ctx, "p-owner", { name: "Owner", role: "owner" });
}

describe("activityTimeline", () => {
  it("a specimen's timeline holds its comments, suggestions and validations in time order", async () => {
    const ctx = owner(moduleContext("circle"));
    await seed(ctx, "validation", { specimen_id: "s-1", author_id: "p-bo", author_name: "Bo", occurred_at: "2026-11-24T09:02:00.000Z", op_id: "seed-3" });
    await seed(ctx, "comment", { specimen_id: "s-1", text: "First seen.", author_id: "p-ada", author_name: "Ada", occurred_at: "2026-11-24T09:00:00.000Z", removed: false, op_id: "seed-1" });
    await seed(ctx, "suggestion", { specimen_id: "s-1", taxon_id: "t-7", traits_json: "[]", author_id: "p-ada", author_name: "Ada", occurred_at: "2026-11-24T09:01:00.000Z", op_id: "seed-2" });
    await seed(ctx, "comment", { specimen_id: "s-2", text: "Elsewhere.", author_id: "p-ada", author_name: "Ada", occurred_at: "2026-11-24T08:00:00.000Z", removed: false, op_id: "seed-4" });
    const result = await activityTimeline(ctx, { specimenId: "s-1" });
    if (result.status !== "ok") throw new Error("expected a timeline");
    expect(result.value.items.map((item) => [item.who.kind, item.what.text])).toEqual([["comment", "First seen."], ["suggestion", "Suggested taxon t-7"], ["validation", "Validated this record"]]);
    expect(result.value.nextCursor).toBe("");
  });

  it("a removed comment is not listed", async () => {
    const ctx = owner(moduleContext("circle"));
    await seed(ctx, "comment", { specimen_id: "s-1", text: "Gone.", author_id: "p-ada", author_name: "Ada", occurred_at: "2026-11-24T09:00:00.000Z", removed: true, op_id: "seed-1" });
    const result = await activityTimeline(ctx, { specimenId: "s-1" });
    if (result.status !== "ok") throw new Error("expected a timeline");
    expect(result.value.items).toEqual([]);
  });

  it("a day-log timeline covers the shared records of the day-log", async () => {
    const ctx = moduleContext("circle");
    await seed(ctx, "shared_record", { record_key: "s-1", day_log_key: "d-1" });
    await seed(ctx, "circle_member", { day_log_id: "d-1", principal_id: "p-bo", display_name: "Bo", role: "member", since: "2026-11-24T09:00:00.000Z", op_id: "seed-1" });
    await seed(ctx, "comment", { specimen_id: "s-1", text: "Kept.", author_id: "p-ada", author_name: "Ada", occurred_at: "2026-11-24T09:00:00.000Z", removed: false, op_id: "seed-2" });
    await seed(ctx, "comment", { specimen_id: "s-2", text: "Dropped.", author_id: "p-ada", author_name: "Ada", occurred_at: "2026-11-24T09:00:00.000Z", removed: false, op_id: "seed-3" });
    const result = await activityTimeline(withPrincipal(ctx, "p-bo"), { dayLogId: "d-1" });
    if (result.status !== "ok") throw new Error("expected a timeline");
    expect(result.value.items.map((item) => item.what.specimenId)).toEqual(["s-1"]);
  });

  it("a suggestion names the taxon and its traits in words", async () => {
    const ctx = owner(moduleContext("circle"));
    await seed(ctx, "suggestion", { specimen_id: "s-1", taxon_id: "t-7", taxon_name: "Oak", traits_json: JSON.stringify([{ trait: "leaf_shape", value: "oval" }]), author_id: "p-ada", author_name: "Ada", occurred_at: "2026-11-24T09:01:00.000Z", op_id: "seed-1" });
    const result = await activityTimeline(ctx, { specimenId: "s-1" });
    if (result.status !== "ok") throw new Error("expected a timeline");
    expect(result.value.items.map((item) => item.what.text)).toEqual(["Suggested Oak: leaf shape oval"]);
  });

  it("a person outside the circle sees no activity", async () => {
    const ctx = moduleContext("circle");
    await seed(ctx, "shared_record", { record_key: "s-1", day_log_key: "d-1" });
    await seed(ctx, "circle_member", { day_log_id: "d-1", principal_id: "p-bo", display_name: "Bo", role: "member", since: "2026-11-24T09:00:00.000Z", op_id: "seed-1" });
    await seed(ctx, "comment", { specimen_id: "s-1", text: "Kept.", author_id: "p-bo", author_name: "Bo", occurred_at: "2026-11-24T09:00:00.000Z", removed: false, op_id: "seed-2" });
    const outsider = withPrincipal(ctx, "p-out");
    const byRecord = await activityTimeline(outsider, { specimenId: "s-1" });
    const byLog = await activityTimeline(outsider, { dayLogId: "d-1" });
    const unscoped = await activityTimeline(outsider, {});
    if (byRecord.status !== "ok" || byLog.status !== "ok" || unscoped.status !== "ok") throw new Error("expected timelines");
    expect(byRecord.value.items).toEqual([]);
    expect(byLog.value.items).toEqual([]);
    expect(unscoped.value.items).toEqual([]);
  });

  it("paging follows the cursor", async () => {
    const ctx = owner(moduleContext("circle"));
    await seed(ctx, "comment", { specimen_id: "s-1", text: "One.", author_id: "p-ada", author_name: "Ada", occurred_at: "2026-11-24T09:00:00.000Z", removed: false, op_id: "seed-1" });
    await seed(ctx, "comment", { specimen_id: "s-1", text: "Two.", author_id: "p-ada", author_name: "Ada", occurred_at: "2026-11-24T09:01:00.000Z", removed: false, op_id: "seed-2" });
    await seed(ctx, "comment", { specimen_id: "s-1", text: "Three.", author_id: "p-ada", author_name: "Ada", occurred_at: "2026-11-24T09:02:00.000Z", removed: false, op_id: "seed-3" });
    const first = await activityTimeline(ctx, { specimenId: "s-1", limit: 2 });
    if (first.status !== "ok") throw new Error("expected a page");
    expect(first.value.items.map((item) => item.what.text)).toEqual(["One.", "Two."]);
    expect(first.value.nextCursor).toBe("2");
    const second = await activityTimeline(ctx, { specimenId: "s-1", cursor: first.value.nextCursor, limit: 2 });
    if (second.status !== "ok") throw new Error("expected a page");
    expect(second.value.items.map((item) => item.what.text)).toEqual(["Three."]);
    expect(second.value.nextCursor).toBe("");
  });
});
