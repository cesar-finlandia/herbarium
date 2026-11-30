import { isErr, ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { contract as keysContract } from "../../keys/contract/index.js";
import { clash, missing, nowIso } from "./common.js";
import { specimenHead } from "./head.js";
import type { In, Out } from "./types.js";

async function confirmedHead(
  ctx: ModuleContext,
  id: string,
): Promise<Result<Out<"confirm_species">>> {
  const reread = await ctx.db.select("specimen", { id });
  if (reread.status !== "ok") throw new Error("records.db: select failed");
  return ok({ specimen: specimenHead(reread.value[0] as Record<string, unknown>) });
}

export async function confirmSpecies(
  ctx: ModuleContext,
  input: In<"confirm_species">,
): Promise<Result<Out<"confirm_species">>> {
  const replayed = await ctx.db.select("confirmation", { op_id: input.opId });
  if (replayed.status !== "ok") throw new Error("records.db: select failed");
  const replay = replayed.value[0];
  if (replay !== undefined) return confirmedHead(ctx, String(replay["specimen_id"]));
  const found = await ctx.db.select("specimen", { id: input.specimenId });
  if (found.status !== "ok") throw new Error("records.db: select failed");
  const specimen = found.value[0];
  if (specimen === undefined) return missing("specimen");
  const state = String(specimen["state"]);
  if (state === "draft" || state === "rejected") return clash("no traits to confirm");
  if (state === "confirmed") return clash("already confirmed");
  const species = await ctx.client(keysContract).get_species({ taxonId: input.taxonId });
  if (isErr(species)) return species;
  const name = species.value.page.head.names.name;
  const family = species.value.page.head.facts.family;
  const made = await ctx.db.insert("confirmation", {
    specimen_id: input.specimenId,
    taxon_id: input.taxonId,
    rank: input.rank,
    name,
    family,
    at: nowIso(),
    op_id: input.opId,
  });
  if (isErr(made)) throw new Error("records.db: insert failed");
  const revision = Number(specimen["revision"]) + 1;
  await ctx.db.update("specimen", { id: input.specimenId }, {
    state: "confirmed",
    name,
    rank: input.rank,
    taxon_id: input.taxonId,
    family,
    revision,
  });
  return confirmedHead(ctx, input.specimenId);
}
