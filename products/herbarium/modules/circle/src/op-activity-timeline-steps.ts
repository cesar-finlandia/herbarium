import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import type { In, Out } from "./types.js";
import { selected } from "./common.js";
import { accountOwner, mayAct, memberOf } from "./access.js";
import { caller, eventOf, suggestionLine } from "./who.js";

function wanted(filter: Set<string> | null, row: Record<string, unknown>): boolean {
  return filter === null || filter.has(String(row["specimen_id"]));
}

function byTime(
  first: Out<"activity_timeline">["items"][number],
  second: Out<"activity_timeline">["items"][number],
): number {
  if (first.who.at !== second.who.at) return first.who.at < second.who.at ? -1 : 1;
  return first.id < second.id ? -1 : first.id > second.id ? 1 : 0;
}

async function memberKeys(ctx: ModuleContext, principalId: string): Promise<Set<string>> {
  const memberships = await selected(ctx, "circle_member", { principal_id: principalId });
  const logs = new Set(memberships.map((row) => String(row["day_log_id"])));
  const shared = await selected(ctx, "shared_record", {});
  const keys = shared
    .filter((row) => logs.has(String(row["day_log_key"])))
    .map((row) => String(row["record_key"]));
  return new Set(keys);
}

export async function resolveFilter(
  ctx: ModuleContext,
  input: In<"activity_timeline">,
): Promise<Result<Set<string> | null>> {
  const me = caller(ctx);
  if (me === null) return ok(new Set<string>());
  if (input.specimenId !== undefined) {
    const allowed = await mayAct(ctx, input.specimenId);
    return ok(allowed ? new Set([input.specimenId]) : new Set<string>());
  }
  if (input.dayLogId !== undefined) {
    const inside = accountOwner(ctx) || (await memberOf(ctx, input.dayLogId, me.id));
    if (!inside) return ok(new Set<string>());
    const rows = await selected(ctx, "shared_record", { day_log_key: input.dayLogId });
    return ok(new Set(rows.map((row) => String(row["record_key"]))));
  }
  if (accountOwner(ctx)) return ok(null);
  return ok(await memberKeys(ctx, me.id));
}

export async function collectComments(
  ctx: ModuleContext,
  filter: Set<string> | null,
): Promise<Out<"activity_timeline">["items"]> {
  const events: Out<"activity_timeline">["items"] = [];
  for (const row of await selected(ctx, "comment", {})) {
    if (row["removed"] === true || !wanted(filter, row)) continue;
    events.push(
      eventOf({
        kind: "comment",
        actor: String(row["author_name"]),
        at: String(row["occurred_at"]),
        text: String(row["text"]),
        specimenId: String(row["specimen_id"]),
        id: String(row["id"]),
      }),
    );
  }
  return events;
}

export async function collectSuggestions(
  ctx: ModuleContext,
  filter: Set<string> | null,
): Promise<Out<"activity_timeline">["items"]> {
  const events: Out<"activity_timeline">["items"] = [];
  for (const row of await selected(ctx, "suggestion", {})) {
    if (!wanted(filter, row)) continue;
    events.push(
      eventOf({
        kind: "suggestion",
        actor: String(row["author_name"]),
        at: String(row["occurred_at"]),
        text: suggestionLine(row),
        specimenId: String(row["specimen_id"]),
        id: String(row["id"]),
      }),
    );
  }
  return events;
}

export async function collectValidations(
  ctx: ModuleContext,
  filter: Set<string> | null,
): Promise<Out<"activity_timeline">["items"]> {
  const events: Out<"activity_timeline">["items"] = [];
  for (const row of await selected(ctx, "validation", {})) {
    if (!wanted(filter, row)) continue;
    events.push(
      eventOf({
        kind: "validation",
        actor: String(row["author_name"]),
        at: String(row["occurred_at"]),
        text: "Validated this record",
        specimenId: String(row["specimen_id"]),
        id: String(row["id"]),
      }),
    );
  }
  return events;
}

export async function collectEvents(
  ctx: ModuleContext,
  filter: Set<string> | null,
): Promise<Out<"activity_timeline">["items"]> {
  const events: Out<"activity_timeline">["items"] = [
    ...(await collectComments(ctx, filter)),
    ...(await collectSuggestions(ctx, filter)),
    ...(await collectValidations(ctx, filter)),
  ];
  events.sort(byTime);
  return events;
}
