import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { readView } from "./settings-store.js";
import type { In, Out } from "./types.js";

export async function getSettings(
  ctx: ModuleContext,
  input: In<"get_settings">,
): Promise<Result<Out<"get_settings">>> {
  void input;
  return ok({ settings: await readView(ctx) });
}
