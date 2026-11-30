import { isErr, ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import type { In, Out } from "./types.js";
import { pageOf, pageWindow } from "./common.js";
import { collectEvents, resolveFilter } from "./op-activity-timeline-steps.js";

export async function activityTimeline(
  ctx: ModuleContext,
  input: In<"activity_timeline">,
): Promise<Result<Out<"activity_timeline">>> {
  const filter = await resolveFilter(ctx, input);
  if (isErr(filter)) return filter;
  const events = await collectEvents(ctx, filter.value);
  const window = pageWindow({ cursor: input.cursor, limit: input.limit });
  return ok(pageOf(events.slice(window.offset, window.offset + window.limit + 1), window));
}
