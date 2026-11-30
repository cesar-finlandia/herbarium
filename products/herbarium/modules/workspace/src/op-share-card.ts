import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { isErr, ok } from "@fp/kernel";
import { contract as recordsContract } from "../../records/contract/index.js";
import { dayCard, plateCard, recordCard } from "./op-share-card-steps.js";
import { mapDownstream } from "./common.js";
import type { In, Out } from "./types.js";

export async function shareCard(
  ctx: ModuleContext,
  input: In<"share_card">,
): Promise<Result<Out<"share_card">>> {
  const record = await ctx.client(recordsContract).get_record({
    specimenId: input.specimenId,
  });
  if (isErr(record)) return mapDownstream(record);
  const draft =
    input.kind === "plate"
      ? await plateCard(ctx, record.value.detail)
      : input.kind === "day"
        ? await dayCard(ctx, record.value.detail)
        : await recordCard(ctx, record.value.detail, record.value.events);
  if (isErr(draft)) return draft;
  const document = {
    kind: input.kind,
    title: draft.value.title,
    lines: draft.value.lines,
    credits: draft.value.credits,
  };
  const bytes = new TextEncoder().encode(JSON.stringify(document));
  const put = await ctx.files.put(`cards/${input.specimenId}-${input.kind}.json`, bytes, {
    contentType: "application/json",
    retentionClass: "until_deletion",
  });
  if (isErr(put)) return put;
  return ok({ cardRef: put.value.artifactId, hasCoordinates: false });
}
