// @vitest-environment jsdom
// covers: CORE-26, VIS-07, UC-11
// products/herbarium/test/onboarding-real.test.ts: the onboarding checklist over the real workspace module
// composed for the browser (DP-ONBOARDING, WU-ONBOARDING-04). The facts come from the real providers of the
// seven local modules; only the cloud is answered, with module.unavailable as in the product.
import { beforeEach, describe, expect, it } from "vitest";
import { err, fixedClock, makeError } from "@fp/kernel";
import type { CapabilityId, PrincipalId, ProductId, Result, TenantId } from "@fp/kernel";
import { createInMemoryContext } from "@fp/contract/testkit";
import type { ModuleClient } from "@fp/contract";
import type { OnboardingView } from "@fp/onboarding";
import { composeBrowser } from "../src/compose.browser.js";
import { contract as workspaceContract } from "../modules/workspace/contract/index.js";
import { provider as keysProvider } from "../modules/keys/src/provider.js";
import { provider as rulesProvider } from "../modules/rules/src/provider.js";
import { provider as recordsProvider } from "../modules/records/src/provider.js";
import { provider as runsProvider } from "../modules/runs/src/provider.js";
import { provider as placesProvider } from "../modules/places/src/provider.js";
import { provider as settingsProvider } from "../modules/settings/src/provider.js";
import { provider as workspaceProvider } from "../modules/workspace/src/provider.js";
import { factsFrom } from "../src/onboarding-facts.js";
import type { FactsSource } from "../src/onboarding-facts.js";
import { createOnboardingService } from "../src/onboarding-service.js";
import type { OnboardingService } from "../src/onboarding-service.js";
import type { StorageLike } from "../src/onboarding-store.js";

const TENANT = "t-onboarding";
const PRINCIPAL = "p-onboarding";
const BROWSER = "field-tablet";
const CLOCK_ISO = "2026-11-24T09:00:00.000Z";

const KEY_TABLE =
  "Family: Betulaceae\nGenus: Betula\nSpecies: Betula pendula Roth | Silver birch\nleaf.length = 5 cm [morph]\nbark.colour = white [bark]";

function deviceStorage(): StorageLike {
  const holder = globalThis as unknown as { localStorage?: StorageLike & { clear(): void } };
  if (holder.localStorage === undefined) throw new Error("jsdom localStorage is not available");
  return holder.localStorage;
}

function setup(): { webWorkspace: ModuleClient<typeof workspaceContract>; service: OnboardingService } {
  const base = createInMemoryContext({
    tenantId: TENANT as TenantId,
    productId: "herbarium" as ProductId,
    capabilityId: "web" as CapabilityId,
    config: {},
    aiResponses: {},
  });
  base.correlation.principalId = PRINCIPAL as PrincipalId;
  const host = composeBrowser({
    local: {
      keys: keysProvider,
      rules: rulesProvider,
      records: recordsProvider,
      runs: runsProvider,
      places: placesProvider,
      settings: settingsProvider,
      workspace: workspaceProvider,
    },
    remote: async () =>
      err(
        makeError({
          class: "upstream_unavailable",
          code: "module.unavailable",
          userMessage: "The cloud is not reachable.",
          operatorDetail: "browser host",
          retryable: true,
        }),
      ),
    base,
  });
  const started = host.start();
  if (started.status !== "ok") throw new Error("the browser host did not start");
  const webWorkspace = host.client("web", workspaceContract);
  const source: FactsSource = {
    fieldReadiness: (input) => webWorkspace.field_readiness(input),
    manageRecords: (input) => webWorkspace.manage_records(input),
  };
  const service = createOnboardingService({
    facts: factsFrom(source, BROWSER),
    storage: deviceStorage(),
    clock: fixedClock(CLOCK_ISO),
  });
  return { webWorkspace, service };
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
  const holder = globalThis as unknown as { localStorage?: { clear(): void } };
  holder.localStorage?.clear();
});

describe("onboarding over the real workspace module", () => {
  it("a clean account shows five steps all todo and percent 0", async () => {
    const { service } = setup();
    const view = await viewed(service.view(TENANT, PRINCIPAL));
    expect(view.steps.map((step: { id: string }) => step.id)).toEqual([
      "add-a-key",
      "get-the-model",
      "ready-for-the-field",
      "first-record",
      "first-confirmation",
    ]);
    expect(view.steps.every((step: { status: string }) => step.status === "todo")).toBe(true);
    expect(view.percent).toBe(0);
    expect(view.nextStepId).toBe("add-a-key");
  });

  it("field_readiness reports not ready and ready-for-the-field stays todo", async () => {
    const { webWorkspace, service } = setup();
    const readiness = await webWorkspace.field_readiness({ browser: BROWSER });
    if (readiness.status === "error") throw new Error(`expected ok, got ${readiness.error.code}`);
    expect(readiness.value.ready).toBe(false);
    const view = await viewed(service.view(TENANT, PRINCIPAL));
    expect(statusOf(view, "ready-for-the-field")).toBe("todo");
  });

  it("an imported key makes add-a-key done and moves the next step", async () => {
    const { webWorkspace, service } = setup();
    const imported = await webWorkspace.import_key({
      opId: "op-onboarding-1",
      title: "Nordic key",
      region: "Nordics",
      licence: "CC-BY-4.0",
      attribution: "By A. Uthor.",
      content: KEY_TABLE,
    });
    if (imported.status === "error") throw new Error(`expected ok, got ${imported.error.code}: ${imported.error.operatorDetail}`);
    expect(imported.value.problems).toEqual([]);
    const view = await viewed(service.view(TENANT, PRINCIPAL));
    expect(statusOf(view, "add-a-key")).toBe("done");
    expect(view.nextStepId).toBe("get-the-model");
  });
});
