// apps/herbarium/src/server/server-host.ts — the server host (DP-APP-HOST §5.7).
//
// All twelve modules sit behind one route with the platform session. The host is built
// with the locked topology and contracts of the server composition root, the twelve
// module providers, and the operator guard as its `authorize` hook. When the circle
// module publishes `circle.invitation_created`, the host calls `onEvent` with that name
// and the published payload, so the invitation reaches the platform membership and the
// mail goes out.
//
// NOTE on retries: `invite_member` is idempotent by `opId` and a replay answers without
// publishing again, but this wrapper cannot tell a replay from a first call, so a
// retried request may notify twice. `identity.invite` stays idempotent for the
// membership; only the mail can double.
import { createModuleHost } from "@fp/contract";
import type { LogPort, ModuleContext, ModuleHost, ProductContext, ProviderFactory } from "@fp/contract";
import { CONTRACTS, TOPOLOGY } from "../../../../products/herbarium/src/compose.js";
import { provider as vocab } from "../../../../products/herbarium/modules/vocab/src/provider.js";
import { provider as keys } from "../../../../products/herbarium/modules/keys/src/provider.js";
import { provider as rules } from "../../../../products/herbarium/modules/rules/src/provider.js";
import { provider as records } from "../../../../products/herbarium/modules/records/src/provider.js";
import { provider as circle } from "../../../../products/herbarium/modules/circle/src/provider.js";
import { provider as runs } from "../../../../products/herbarium/modules/runs/src/provider.js";
import { provider as places } from "../../../../products/herbarium/modules/places/src/provider.js";
import { provider as settings } from "../../../../products/herbarium/modules/settings/src/provider.js";
import { provider as workspace } from "../../../../products/herbarium/modules/workspace/src/provider.js";
import { provider as web } from "../../../../products/herbarium/modules/web/src/provider.js";
import { provider as android } from "../../../../products/herbarium/modules/android/src/provider.js";
import { provider as checks } from "../../../../products/herbarium/modules/checks/src/provider.js";
import { authorize } from "./authorize.js";

export interface ServerHostDeps {
  base: ProductContext<unknown>;
  operator: boolean;
  onEvent: (name: string, payload: unknown) => Promise<void>;
}

export function createServerHost(deps: ServerHostDeps): ModuleHost {
  const providers: Record<string, ProviderFactory> = {
    vocab,
    keys,
    rules,
    records,
    circle: withInvitationEvent(circle, deps.onEvent, deps.base.log),
    runs,
    places,
    settings,
    workspace,
    web,
    android,
    checks,
  };
  return createModuleHost({
    topology: TOPOLOGY,
    contracts: CONTRACTS,
    providers,
    base: deps.base,
    authorize: authorize(deps.operator),
  });
}

function withInvitationEvent(
  factory: ProviderFactory,
  onEvent: ServerHostDeps["onEvent"],
  log: LogPort,
): ProviderFactory {
  return (ctx: ModuleContext) => {
    const impl = factory(ctx);
    const invite = impl.operations["invite_member"];
    if (invite === undefined) return impl;
    return {
      ...impl,
      operations: {
        ...impl.operations,
        invite_member: async (input: unknown, invocation: ModuleContext) => {
          const result = await invite(input, invocation);
          if (result.status === "ok") {
            const body = input as { dayLogId: string; email: string };
            const value = result.value as { invitationId: string };
            try {
              await onEvent("circle.invitation_created", {
                invitationId: value.invitationId,
                dayLogId: body.dayLogId,
                email: body.email,
              });
            } catch (error) {
              log.warn("circle invitation event failed", {
                detail: error instanceof Error ? error.message : String(error),
              });
            }
          }
          return result;
        },
      },
    };
  };
}
