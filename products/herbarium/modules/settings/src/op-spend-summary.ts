import { isErr, ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { contract as runsContract } from "../../runs/contract/index.js";
import { readView } from "./settings-store.js";
import type { In, Out } from "./types.js";

function periodOf(days: number | undefined): number {
  if (days === undefined || !Number.isInteger(days)) return 7;
  if (days < 1 || days > 90) return 7;
  return days;
}

function priceOf(ctx: ModuleContext): number {
  const raw = ctx.config["cloud_call_micros"];
  if (typeof raw !== "number" || !Number.isInteger(raw)) return 3000;
  return raw;
}

async function listedRuns(
  ctx: ModuleContext,
): Promise<Result<{ startedAt: string; costMicros: number; calls: number }[]>> {
  const runs: { startedAt: string; costMicros: number; calls: number }[] = [];
  let cursor: string | undefined = undefined;
  for (let page = 0; page < 5; page += 1) {
    const args = cursor === undefined ? { limit: 100 } : { limit: 100, cursor };
    const listed = await ctx.client(runsContract).list_runs(args);
    if (isErr(listed)) return listed;
    for (const item of listed.value.items) {
      const startedAt = item.run.startedAt;
      const tally = { costMicros: item.tally.costMicros, calls: item.tally.calls };
      runs.push({ startedAt, ...tally });
    }
    if (listed.value.nextCursor === "") break;
    cursor = listed.value.nextCursor;
  }
  return ok(runs);
}

export async function spendSummary(
  ctx: ModuleContext,
  input: In<"spend_summary">,
): Promise<Result<Out<"spend_summary">>> {
  const days = periodOf(input.days);
  const listed = await listedRuns(ctx);
  if (isErr(listed)) return listed;
  const now = Date.now();
  const sums = new Map<string, { costMicros: number; calls: number }>();
  for (const run of listed.value) {
    if (!Number.isFinite(new Date(run.startedAt).getTime())) continue;
    if (new Date(run.startedAt).getTime() < now - days * 86400000) continue;
    const day = `${run.startedAt.slice(0, 10)}T00:00:00.000Z`;
    const sum = sums.get(day) ?? { costMicros: 0, calls: 0 };
    sum.costMicros += run.costMicros;
    sum.calls += run.calls;
    sums.set(day, sum);
  }
  const account = String(ctx.correlation.tenantId ?? "account");
  const rows = [...sums.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .slice(0, 50)
    .map(([day, spend]) => ({ day, account, spend }));
  const today = `${new Date(now).toISOString().slice(0, 10)}T00:00:00.000Z`;
  const todayMicros = sums.get(today)?.costMicros ?? 0;
  const view = await readView(ctx);
  return ok({ rows, todayMicros, capMicros: view.limits.dailyCloudCap * priceOf(ctx) });
}
