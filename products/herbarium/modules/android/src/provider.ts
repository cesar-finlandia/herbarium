import type { ModuleContext, ProviderFactory, ProviderImpl } from "@fp/contract";

export const provider: ProviderFactory = (
  _ctx: ModuleContext,
): ProviderImpl => ({ operations: {} });
