import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { isErr, ok } from "@fp/kernel";
import { contract as circleContract } from "../../circle/contract/index.js";
import { mapDownstream } from "./common.js";
import type { In, Out } from "./types.js";

export async function listShared(
  ctx: ModuleContext,
  input: In<"list_shared">,
): Promise<Result<Out<"list_shared">>> {
  const listed = await ctx.client(circleContract).list_shared({
    cursor: input.cursor,
    limit: input.limit,
  });
  if (isErr(listed)) return mapDownstream(listed);
  return ok(listed.value);
}

export async function readSharedRecord(
  ctx: ModuleContext,
  input: In<"read_shared_record">,
): Promise<Result<Out<"read_shared_record">>> {
  const circle = ctx.client(circleContract);
  const shared = await circle.read_shared({ recordKey: input.recordKey });
  if (isErr(shared)) return mapDownstream(shared);
  const timeline = await circle.activity_timeline({ specimenId: input.recordKey, limit: 50 });
  if (isErr(timeline)) return mapDownstream(timeline);
  return ok({
    record: { head: shared.value.head, content: shared.value.content },
    viewer: shared.value.viewer,
    activity: timeline.value.items,
  });
}

export async function rememberCircle(
  ctx: ModuleContext,
  input: In<"remember_circle">,
): Promise<Result<Out<"remember_circle">>> {
  const remembered = await ctx.client(circleContract).remember_circle({
    opId: input.opId,
    circle: input.circle,
    dayLogKey: input.dayLogKey,
    owner: input.owner,
  });
  if (isErr(remembered)) return mapDownstream(remembered);
  return ok(remembered.value);
}

export async function listCircles(
  ctx: ModuleContext,
  _input: In<"list_circles">,
): Promise<Result<Out<"list_circles">>> {
  const circles = await ctx.client(circleContract).list_circles({});
  if (isErr(circles)) return mapDownstream(circles);
  return ok(circles.value);
}
