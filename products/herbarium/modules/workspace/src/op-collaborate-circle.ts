import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { isErr, ok } from "@fp/kernel";
import { contract as circleContract } from "../../circle/contract/index.js";
import { recordKeyOf } from "./circle-keys.js";
import { mapDownstream, refuse } from "./common.js";
import { suggestFromTraits } from "./op-collaborate-circle-steps.js";
import type { In, Out } from "./types.js";

export async function collaborateCircle(
  ctx: ModuleContext,
  input: In<"collaborate_circle">,
): Promise<Result<Out<"collaborate_circle">>> {
  const circle = ctx.client(circleContract);
  const ref = await recordKeyOf(ctx, input.specimenId);
  if (isErr(ref)) return ref;
  if (input.action === "comment") {
    if (input.text === undefined || input.text.trim() === "") {
      return refuse("text");
    }
    const posted = await circle.post_comment({
      opId: input.opId,
      specimenId: ref.value.key,
      text: input.text,
    });
    if (isErr(posted)) return mapDownstream(posted);
    return ok({ event: posted.value.event });
  }
  if (input.action === "suggest") {
    const suggested = await suggestFromTraits(ctx, input);
    if (isErr(suggested)) return suggested;
    return ok({ event: suggested.value.event });
  }
  const validated = await circle.validate_record({
    opId: input.opId,
    specimenId: ref.value.key,
  });
  if (isErr(validated)) return mapDownstream(validated);
  return ok({ validations: validated.value.validations });
}
