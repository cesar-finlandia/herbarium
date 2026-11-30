import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import type { In, Out } from "./types.js";
import { inserted, refuse, selected } from "./common.js";
import { caller } from "./who.js";

function byCircleThenKey(a: Record<string, unknown>, b: Record<string, unknown>): number {
  const circleA = String(a["circle_ref"]);
  const circleB = String(b["circle_ref"]);
  if (circleA !== circleB) return circleA < circleB ? -1 : 1;
  const keyA = String(a["day_log_key"]);
  const keyB = String(b["day_log_key"]);
  if (keyA === keyB) return 0;
  return keyA < keyB ? -1 : 1;
}

export async function rememberCircle(
  ctx: ModuleContext,
  input: In<"remember_circle">,
): Promise<Result<Out<"remember_circle">>> {
  const me = caller(ctx);
  if (me === null) return refuse("no principal");
  const known = (
    await selected(ctx, "joined_circle", {
      principal_id: me.id,
      circle_ref: input.circle,
      day_log_key: input.dayLogKey,
    })
  )[0];
  if (known !== undefined) return ok({ remembered: false });
  await inserted(ctx, "joined_circle", {
    circle_ref: input.circle,
    day_log_key: input.dayLogKey,
    owner_name: input.owner,
    principal_id: me.id,
    op_id: input.opId,
  });
  return ok({ remembered: true });
}

export async function listCircles(
  ctx: ModuleContext,
  input: In<"list_circles">,
): Promise<Result<Out<"list_circles">>> {
  void input;
  const me = caller(ctx);
  if (me === null) return ok({ circles: [] });
  const rows = await selected(ctx, "joined_circle", { principal_id: me.id });
  const circles = rows
    .sort(byCircleThenKey)
    .slice(0, 50)
    .map((row) => ({
      circle: String(row["circle_ref"]),
      dayLogKey: String(row["day_log_key"]),
      owner: String(row["owner_name"]),
    }));
  return ok({ circles });
}
