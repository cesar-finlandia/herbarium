import type { ModuleContext } from "@fp/contract";
import { isErr } from "@fp/kernel";
import { contract as rulesContract } from "../../rules/contract/index.js";
import { mapDownstream, refuse } from "./common.js";

export async function checkSpecies(
  ctx: ModuleContext,
  traits: { trait: string; value: string }[],
  taxonId: string,
) {
  const rules = ctx.client(rulesContract);
  const check = await rules.suggestion_check({ traits, taxonId });
  if (isErr(check)) return mapDownstream(check);
  if (!check.value.admitted) {
    return refuse("the traits do not admit this species");
  }
  return { status: "ok" as const, value: { admitted: true as const } };
}

export async function admitRankForConfirm(
  ctx: ModuleContext,
  traits: { trait: string; value: string }[],
  rank: string,
  taxonId: string,
) {
  const rules = ctx.client(rulesContract);
  const admitted = await rules.admit_rank({ traits });
  if (isErr(admitted)) return mapDownstream(admitted);
  if (
    admitted.value.rank !== rank ||
    admitted.value.taxonId !== taxonId
  ) {
    return refuse("the traits do not admit this rank");
  }
  return { status: "ok" as const, value: { admitted: true as const } };
}
