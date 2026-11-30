// products/herbarium/src/onboarding-service.ts: the onboarding service of Herbarium (DP-ONBOARDING).
//
// It runs the real @fp/onboarding engine over the definition detected from the module facts, with progress saved in
// the device store.
import { createOnboarding } from "@fp/onboarding";
import type { OnboardingView } from "@fp/onboarding";
import type { Clock, Result } from "@fp/kernel";
import { definition } from "./onboarding.js";
import type { OnboardingFacts } from "./onboarding.js";
import { deviceStore } from "./onboarding-store.js";
import type { StorageLike } from "./onboarding-store.js";

export interface OnboardingServiceDeps {
  facts: () => Promise<OnboardingFacts>;
  storage: StorageLike;
  clock: Clock;
}

export interface OnboardingService {
  view(tenantId: string, principalId: string): Promise<Result<OnboardingView>>;
  skip(tenantId: string, principalId: string, stepId: string): Promise<Result<OnboardingView>>;
  dismiss(tenantId: string, principalId: string): Promise<Result<OnboardingView>>;
  reopen(tenantId: string, principalId: string): Promise<Result<OnboardingView>>;
}

export function createOnboardingService(deps: OnboardingServiceDeps): OnboardingService {
  const engine = createOnboarding({ store: deviceStore(deps.storage), clock: deps.clock });
  return {
    view: (tenantId, principalId) => engine.evaluate(tenantId, principalId, definition(deps.facts)),
    skip: (tenantId, principalId, stepId) => engine.skip(tenantId, principalId, definition(deps.facts), stepId),
    dismiss: (tenantId, principalId) => engine.dismiss(tenantId, principalId, definition(deps.facts)),
    reopen: (tenantId, principalId) => engine.reopen(tenantId, principalId, definition(deps.facts)),
  };
}
