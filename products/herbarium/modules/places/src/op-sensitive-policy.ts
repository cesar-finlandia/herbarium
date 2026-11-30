import type { ModuleContext } from "@fp/contract";
import { ok } from "@fp/kernel";
import type { Result } from "@fp/kernel";
import type { In, Out } from "./types.js";

export async function sensitivePolicy(
  ctx: ModuleContext,
  input: In<"sensitive_policy">,
): Promise<Result<Out<"sensitive_policy">>> {
  void ctx;
  if (input.sensitive) {
    return ok({ keepCoordinates: false, allowCloud: false, shareCoordinates: false });
  }
  return ok({ keepCoordinates: true, allowCloud: true, shareCoordinates: true });
}
