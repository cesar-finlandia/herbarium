// products/herbarium/src/onboarding-facts.ts: reads the onboarding facts from the workspace module (DP-ONBOARDING).
import type { Result } from "@fp/kernel";
import type { OnboardingFacts } from "./onboarding.js";

export interface FactsSource {
  fieldReadiness(input: {
    browser: string;
  }): Promise<Result<{ checks: { item: "shell" | "model" | "packs" | "sync"; ready: boolean }[]; ready: boolean }>>;
  manageRecords(input: {
    state?: "draft" | "tied" | "awaiting" | "confirmed" | "rejected";
  }): Promise<Result<{ records: number }>>;
}

export function factsFrom(source: FactsSource, browser: string): () => Promise<OnboardingFacts> {
  return async (): Promise<OnboardingFacts> => {
    const readiness = await source.fieldReadiness({ browser });
    if (readiness.status === "error") throw new Error("facts: " + readiness.error.code);
    const all = await source.manageRecords({});
    if (all.status === "error") throw new Error("facts: " + all.error.code);
    const confirmed = await source.manageRecords({ state: "confirmed" });
    if (confirmed.status === "error") throw new Error("facts: " + confirmed.error.code);
    const byItem = new Map(readiness.value.checks.map((check) => [check.item, check.ready]));
    return {
      keyPack: byItem.get("packs") ?? false,
      model: byItem.get("model") ?? false,
      shell: byItem.get("shell") ?? false,
      synced: byItem.get("sync") ?? false,
      records: all.value.records,
      confirmed: confirmed.value.records,
    };
  };
}
