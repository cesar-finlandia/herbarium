import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { admit } from "./admit.js";
import { loadKeyIndex } from "./key-index.js";
import type { In, Out } from "./types.js";

export async function admitRank(
  ctx: ModuleContext,
  input: In<"admit_rank">,
): Promise<Result<Out<"admit_rank">>> {
  const loaded = await loadKeyIndex(ctx, input.packIds ?? []);
  if (loaded.status === "error") return loaded;
  const raw = ctx.config["fit_gap_min"];
  const gapMin = typeof raw === "number" && Number.isInteger(raw) && raw >= 1 ? raw : 1;
  return { status: "ok", value: admit(loaded.value, input.traits, gapMin) };
}
