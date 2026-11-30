import type { ModuleContext } from "@fp/contract";
import type { Out } from "./types.js";
import { selected } from "./common.js";
import { accountOwner } from "./access.js";
import { caller } from "./who.js";

type Head = Out<"read_shared">["head"];
type Rank = Head["status"]["identity"]["rank"];
type State = Head["status"]["flags"]["state"];
type Lane = Head["status"]["flags"]["lane"];

function byDayThenKey(a: Record<string, unknown>, b: Record<string, unknown>): number {
  const dayA = String(a["day"]);
  const dayB = String(b["day"]);
  if (dayA !== dayB) return dayA < dayB ? 1 : -1;
  const keyA = String(a["record_key"]);
  const keyB = String(b["record_key"]);
  if (keyA === keyB) return 0;
  return keyA < keyB ? -1 : 1;
}

export async function visibleRows(ctx: ModuleContext): Promise<Record<string, unknown>[]> {
  const me = caller(ctx);
  if (me === null) return [];
  if (accountOwner(ctx)) return [...(await selected(ctx, "shared_record", {}))].sort(byDayThenKey);
  const memberships = await selected(ctx, "circle_member", { principal_id: me.id });
  const logs = new Set(memberships.map((row) => String(row["day_log_id"])));
  const shared = await selected(ctx, "shared_record", {});
  return shared.filter((row) => logs.has(String(row["day_log_key"]))).sort(byDayThenKey);
}

export async function sharedHead(
  ctx: ModuleContext,
  row: Record<string, unknown>,
): Promise<Head> {
  const validations = (
    await selected(ctx, "validation", { specimen_id: String(row["record_key"]) })
  ).length;
  const name = String(row["name"] ?? "");
  const rank = String(row["rank"] ?? "");
  const lane = String(row["lane"] ?? "");
  const placeName = String(row["place_name"] ?? "");
  return {
    ref: {
      recordKey: String(row["record_key"]),
      dayLog: {
        key: String(row["day_log_key"]),
        label: { name: String(row["day_log_name"]), ...(placeName === "" ? {} : { placeName }) },
        day: String(row["day"]),
      },
    },
    status: {
      identity: {
        ...(name === "" ? {} : { name }),
        ...(rank === "" ? {} : { rank: rank as Rank }),
      },
      flags: {
        state: String(row["state"]) as State,
        ...(lane === "" ? {} : { lane: lane as Lane }),
        sensitive: row["sensitive"] === true,
      },
    },
    tally: { revision: Number(row["revision"]), validations, owner: String(row["owner_name"]) },
  };
}
