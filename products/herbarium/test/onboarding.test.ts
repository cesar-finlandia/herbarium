// covers: CORE-26, VIS-07, UC-11
// products/herbarium/test/onboarding.test.ts: the five first-run steps detected from real facts (DP-ONBOARDING,
// WU-ONBOARDING-01). Uses the real createOnboarding engine with the real deviceStore over a Map.
import { describe, expect, it } from "vitest";
import { fixedClock } from "@fp/kernel";
import type { Result } from "@fp/kernel";
import { createOnboarding } from "@fp/onboarding";
import type { Onboarding, OnboardingView } from "@fp/onboarding";
import { definition } from "../src/onboarding.js";
import type { OnboardingFacts } from "../src/onboarding.js";
import { deviceStore } from "../src/onboarding-store.js";
import type { StorageLike } from "../src/onboarding-store.js";

const EMPTY_FACTS: OnboardingFacts = {
  keyPack: false,
  model: false,
  shell: false,
  synced: false,
  records: 0,
  confirmed: 0,
};

function memoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key: string): string | null => {
      const found = map.get(key);
      return found === undefined ? null : found;
    },
    setItem: (key: string, value: string): void => {
      map.set(key, value);
    },
  };
}

interface Harness {
  engine: Onboarding;
  read: () => Promise<OnboardingFacts>;
  calls: { count: number };
  current: OnboardingFacts;
}

function harness(): Harness {
  const calls = { count: 0 };
  const current: OnboardingFacts = { ...EMPTY_FACTS };
  const read = async (): Promise<OnboardingFacts> => {
    calls.count += 1;
    return { ...current };
  };
  const engine = createOnboarding({ store: deviceStore(memoryStorage()), clock: fixedClock("2026-11-24T09:00:00.000Z") });
  return { engine, read, calls, current };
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

describe("onboarding definition", () => {
  it("an empty account has no step done and the next step is add-a-key", async () => {
    const h = harness();
    const view = await viewed(h.engine.evaluate("t-empty", "p-empty", definition(h.read)));
    expect(view.steps.map((entry: { id: string }) => entry.id)).toEqual([
      "add-a-key",
      "get-the-model",
      "ready-for-the-field",
      "first-record",
      "first-confirmation",
    ]);
    expect(view.steps.every((entry: { status: string }) => entry.status === "todo")).toBe(true);
    expect(view.nextStepId).toBe("add-a-key");
    expect(view.percent).toBe(0);
    expect(view.finished).toBe(false);
  });

  it("a key pack makes add-a-key done", async () => {
    const h = harness();
    h.current.keyPack = true;
    const view = await viewed(h.engine.evaluate("t-key", "p-key", definition(h.read)));
    expect(statusOf(view, "add-a-key")).toBe("done");
    expect(view.nextStepId).toBe("get-the-model");
    expect(view.percent).toBe(20);
  });

  it("ready-for-the-field needs shell, model, key pack and sync together", async () => {
    const h = harness();
    h.current.shell = true;
    h.current.model = true;
    h.current.keyPack = true;
    const partial = await viewed(h.engine.evaluate("t-ready", "p-ready", definition(h.read)));
    expect(statusOf(partial, "ready-for-the-field")).toBe("todo");
    h.current.synced = true;
    const full = await viewed(h.engine.evaluate("t-ready", "p-ready", definition(h.read)));
    expect(statusOf(full, "ready-for-the-field")).toBe("done");
  });

  it("a record makes first-record done and a confirmation makes first-confirmation done", async () => {
    const h = harness();
    h.current.records = 1;
    const recorded = await viewed(h.engine.evaluate("t-record", "p-record", definition(h.read)));
    expect(statusOf(recorded, "first-record")).toBe("done");
    expect(statusOf(recorded, "first-confirmation")).toBe("todo");
    h.current.confirmed = 1;
    const confirmed = await viewed(h.engine.evaluate("t-record", "p-record", definition(h.read)));
    expect(statusOf(confirmed, "first-confirmation")).toBe("done");
    expect(confirmed.nextStepId).toBe("add-a-key");
  });

  it("a step stays done after its fact goes away", async () => {
    const h = harness();
    h.current.keyPack = true;
    const before = await viewed(h.engine.evaluate("t-sticky", "p-sticky", definition(h.read)));
    expect(statusOf(before, "add-a-key")).toBe("done");
    h.current.keyPack = false;
    const after = await viewed(h.engine.evaluate("t-sticky", "p-sticky", definition(h.read)));
    expect(statusOf(after, "add-a-key")).toBe("done");
  });

  it("the facts function is called once per detection", async () => {
    const h = harness();
    await viewed(h.engine.evaluate("t-once", "p-once", definition(h.read)));
    expect(h.calls.count).toBe(5);
    const def = definition(h.read);
    const first = def.steps[0];
    if (first === undefined) throw new Error("missing first step");
    await first.detect("t-once", "p-once");
    expect(h.calls.count).toBe(6);
  });
});
