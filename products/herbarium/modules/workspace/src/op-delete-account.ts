import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { isErr, ok } from "@fp/kernel";
import type { PlatformError } from "@fp/kernel";
import { contract as circleContract } from "../../circle/contract/index.js";
import { contract as recordsContract } from "../../records/contract/index.js";
import { contract as settingsContract } from "../../settings/contract/index.js";
import { mapDownstream, storeUnavailable } from "./common.js";
import type { In, Out } from "./types.js";

export async function deleteAccount(
  ctx: ModuleContext,
  input: In<"delete_account">,
): Promise<Result<Out<"delete_account">>> {
  const withdrawn = await ctx.client(circleContract).withdraw_shared({ opId: `${input.opId}:cir` });
  if (isErr(withdrawn)) {
    if (withdrawn.error.class === "upstream_unavailable") return storeUnavailable(withdrawn.error);
    return mapDownstream(withdrawn);
  }
  const settings = ctx.client(settingsContract);
  const request = await settings.request_deletion({
    opId: `${input.opId}:req`,
    confirmation: input.confirmation,
  });
  if (isErr(request)) return mapDownstream(request);
  const purge = await ctx.client(recordsContract).delete_records({
    opId: `${input.opId}:rec`,
  });
  if (isErr(purge)) {
    if (purge.error.class === "upstream_unavailable") {
      return storeUnavailable({
        ...purge.error,
        operatorDetail: `${purge.error.operatorDetail} requestId=${request.value.requestId}`,
      });
    }
    const failure: { status: "error"; error: PlatformError } = {
      status: "error",
      error: {
        class: purge.error.class,
        code: purge.error.code,
        userMessage: purge.error.userMessage,
        operatorDetail: `${purge.error.operatorDetail} requestId=${request.value.requestId}`,
        retryable: purge.error.retryable,
      },
    };
    return mapDownstream(failure);
  }
  return ok({ requestId: request.value.requestId, purgeAfter: request.value.purgeAfter });
}
