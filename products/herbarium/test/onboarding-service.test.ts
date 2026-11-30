// @vitest-environment jsdom
// covers: CORE-26, VIS-07, UC-11
// products/herbarium/test/onboarding-service.test.ts: the onboarding service over the real engine and the real
// device Storage (DP-ONBOARDING, WU-ONBOARDING-03). Fixed clock 2026-11-24T09:00:00.000Z.
import { beforeEach, describe, expect, it } from "vitest";
import { fixedClock } from "@fp/kernel";
import type { Result } from "@fp/kernel";
import type { OnboardingView } from "@fp/onboarding";
import { createOnboardingService } from "../src/onboarding-service.js";
import type { OnboardingService } from "../src/onboarding-service.js";
import type { OnboardingFacts } from "../src/onboarding.js";
import type { StorageLike } from "../src/onboarding-store.js";

interface TestStorage extends StorageLike {
  clear(): void;
}

function testStorage(): TestStorage {
  const holder = globalThis as unknown as { localStorage?: TestStorage };
  if (holder.localStorage === undefined) throw new Error("jsdom localStorage is not available");
  return holder.localStorage;
}

const EMPTY_FACTS: OnboardingFacts = {
  keyPack: false,
  model: false,
  shell: false,
  synced: false,
  records: 0,
  confirmed: 0,
};

function service(current: OnboardingFacts): OnboardingService {
  return createOnboardingService({
    facts: async () => ({ ...current }),
    storage: testStorage(),
    clock: fixedClock("2026-11-24T09:00:00.000Z"),
  });
}

async function viewed(promise: Promise<Result<OnboardingView>>): Promise<OnboardingView> {
  const result = await promise;
  if (result.status === "error") throw new Error(`expected ok, got ${result.error.code}: ${result.error.operatorDetail}`);
  return result.value;
}

function statusOf(view: OnboardingView, stepId: string): string {
  const step = view.steps.find((entry: { id: string }) => entry.id === stepId);
  if (step === undefined) throw new Error(`missing step ${stepId}`);
  return step.status;
}

beforeEach(() => {
  testStorage().clear();
});

describe("createOnboardingService", () => {
  it("view of an empty account has percent 0 and nextStepId add-a-key", async () => {
    const view = await viewed(service({ ...EMPTY_FACTS }).view("t-svc-empty", "p-svc-empty"));
    expect(view.percent).toBe(0);
    expect(view.nextStepId).toBe("add-a-key");
    expect(view.dismissed).toBe(false);
    expect(view.finished).toBe(false);
  });

  it("skip of get-the-model marks it skipped and skip of add-a-key is refused", async () => {
    const svc = service({ ...EMPTY_FACTS });
    const skipped = await viewed(svc.skip("t-svc-skip", "p-svc-skip", "get-the-model"));
    expect(statusOf(skipped, "get-the-model")).toBe("skipped");
    expect(skipped.nextStepId).toBe("add-a-key");
    const refused = await svc.skip("t-svc-skip", "p-svc-skip", "add-a-key");
    expect(refused.status).toBe("error");
    if (refused.status !== "error") throw new Error("expected error");
    expect(refused.error.code).toBe("onboarding.step_not_skippable");
  });

  it("dismiss then reopen toggles dismissed", async () => {
    const svc = service({ ...EMPTY_FACTS });
    const dismissed = await viewed(svc.dismiss("t-svc-dismiss", "p-svc-dismiss"));
    expect(dismissed.dismissed).toBe(true);
    expect(dismissed.visible).toBe(false);
    const reopened = await viewed(svc.reopen("t-svc-dismiss", "p-svc-dismiss"));
    expect(reopened.dismissed).toBe(false);
  });

  it("two services over the same storage see the same state", async () => {
    const current: OnboardingFacts = { ...EMPTY_FACTS };
    const first = service(current);
    const second = service(current);
    await viewed(first.skip("t-svc-shared", "p-svc-shared", "get-the-model"));
    const view = await viewed(second.view("t-svc-shared", "p-svc-shared"));
    expect(statusOf(view, "get-the-model")).toBe("skipped");
  });
});
