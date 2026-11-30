import type { ModuleContext } from "@fp/contract";
import { isErr, ok } from "@fp/kernel";
import { contract as circleContract } from "../../circle/contract/index.js";
import { contract as keysContract } from "../../keys/contract/index.js";
import { contract as rulesContract } from "../../rules/contract/index.js";
import { recordKeyOf } from "./circle-keys.js";
import { mapDownstream, refuse } from "./common.js";
import type { In } from "./types.js";

export async function suggestFromTraits(ctx: ModuleContext, input: In<"collaborate_circle">) {
  if (input.taxonId === undefined) return refuse("taxonId");
  const rules = ctx.client(rulesContract);
  const keys = ctx.client(keysContract);
  const circle = ctx.client(circleContract);
  const ref = await recordKeyOf(ctx, input.specimenId);
  if (isErr(ref)) return ref;
  let traits = input.traits ?? ref.value.traits;
  if (traits === null || traits === undefined) {
    const shared = await circle.read_shared({ recordKey: ref.value.key });
    if (isErr(shared)) return mapDownstream(shared);
    traits = shared.value.content.traits;
  }
  const checked = await rules.suggestion_check({ traits, taxonId: input.taxonId });
  if (isErr(checked)) return mapDownstream(checked);
  const page = await keys.get_species({ taxonId: input.taxonId });
  if (isErr(page)) return mapDownstream(page);
  const suggested = await circle.suggest_species({
    opId: input.opId,
    specimenId: ref.value.key,
    taxonId: input.taxonId,
    traits,
    taxonName: page.value.page.head.names.name,
  });
  if (isErr(suggested)) return mapDownstream(suggested);
  return ok({ event: suggested.value.event });
}
