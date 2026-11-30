import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { missing, refuse } from "./common.js";
import { specimenHead } from "./head.js";
import type { In, Out } from "./types.js";

export async function rejectWithNote(
  ctx: ModuleContext,
  input: In<"reject_with_note">,
): Promise<Result<Out<"reject_with_note">>> {
  const found = await ctx.db.select("specimen", { id: input.specimenId });
  if (found.status !== "ok") throw new Error("records.db: select failed");
  const specimen = found.value[0];
  if (specimen === undefined) return missing("specimen");
  if (input.note.trim() === "") return refuse("note");
  const revision = Number(specimen["revision"]) + 1;
  await ctx.db.update("specimen", { id: input.specimenId }, {
    state: "rejected",
    reject_note: input.note,
    revision,
  });
  const reread = await ctx.db.select("specimen", { id: input.specimenId });
  if (reread.status !== "ok") throw new Error("records.db: select failed");
  return ok({ specimen: specimenHead(reread.value[0] as Record<string, unknown>) });
}
