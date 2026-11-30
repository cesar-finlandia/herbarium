// products/herbarium/src/onboarding-store.ts: the onboarding progress store on the device (DP-ONBOARDING).
//
// Progress is saved in the device storage, keyed by account and person; a new device recomputes every done step
// from its facts.
import { err, makeError, ok } from "@fp/kernel";
import type { Result } from "@fp/kernel";
import type { OnboardingState, OnboardingStore } from "@fp/onboarding";

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function keyFor(tenantId: string, principalId: string, definitionId: string): string {
  return `herbarium.onboarding.${tenantId}.${principalId}.${definitionId}`;
}

function conflict(): Result<never> {
  return err(
    makeError({
      class: "conflict",
      code: "onboarding.conflict",
      userMessage: "Your progress changed on this device. Try again.",
      operatorDetail: "conflict: expected version does not match the stored onboarding state",
    }),
  );
}

function corrupt(): Result<never> {
  return err(
    makeError({
      class: "internal",
      code: "onboarding.store_corrupt",
      userMessage: "Your saved progress cannot be read on this device.",
      operatorDetail: "store_corrupt: the stored onboarding state is not JSON",
    }),
  );
}

export function deviceStore(storage: StorageLike): OnboardingStore {
  return {
    get(tenantId: string, principalId: string, definitionId: string): Promise<Result<OnboardingState | null>> {
      const raw = storage.getItem(keyFor(tenantId, principalId, definitionId));
      if (raw === null) return Promise.resolve(ok(null));
      try {
        return Promise.resolve(ok(JSON.parse(raw) as OnboardingState));
      } catch {
        return Promise.resolve(corrupt() as Result<OnboardingState | null>);
      }
    },
    save(state: OnboardingState, expectedVersion: number | null): Promise<Result<void>> {
      const raw = storage.getItem(keyFor(state.tenantId, state.principalId, state.definitionId));
      if (raw === null) {
        if (expectedVersion !== null) return Promise.resolve(conflict() as Result<void>);
        storage.setItem(keyFor(state.tenantId, state.principalId, state.definitionId), JSON.stringify(state));
        return Promise.resolve(ok(undefined));
      }
      let current: OnboardingState;
      try {
        current = JSON.parse(raw) as OnboardingState;
      } catch {
        return Promise.resolve(corrupt() as Result<void>);
      }
      if (current.version !== expectedVersion) return Promise.resolve(conflict() as Result<void>);
      storage.setItem(keyFor(state.tenantId, state.principalId, state.definitionId), JSON.stringify(state));
      return Promise.resolve(ok(undefined));
    },
  };
}
