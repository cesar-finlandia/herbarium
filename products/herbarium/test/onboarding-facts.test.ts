// covers: CORE-26, UC-11
// products/herbarium/test/onboarding-facts.test.ts: the facts reader over the workspace module shape
// (DP-ONBOARDING, WU-ONBOARDING-03). The FactsSource is an object written in this test with the exact method names
// and result shapes of onboarding-facts.ts.
import { describe, expect, it } from "vitest";
import { err, makeError, ok } from "@fp/kernel";
import { factsFrom } from "../src/onboarding-facts.js";
import type { FactsSource } from "../src/onboarding-facts.js";

type Check = { item: "shell" | "model" | "packs" | "sync"; ready: boolean };

function fake(options: {
  checks: Check[];
  recordsAll: number;
  recordsConfirmed: number;
  calls: string[];
  failFieldReadiness?: boolean;
}): FactsSource {
  return {
    fieldReadiness: async (input: { browser: string }) => {
      options.calls.push(`fieldReadiness:${input.browser}`);
      if (options.failFieldReadiness === true) {
        return err(
          makeError({
            class: "upstream_unavailable",
            code: "module.unavailable",
            userMessage: "The cloud is not reachable.",
            operatorDetail: "browser host",
          }),
        );
      }
      return ok({ checks: options.checks, ready: options.checks.every((check) => check.ready) });
    },
    manageRecords: async (input: { state?: "draft" | "tied" | "awaiting" | "confirmed" | "rejected" }) => {
      options.calls.push(`manageRecords:${input.state ?? ""}`);
      return ok({ records: input.state === "confirmed" ? options.recordsConfirmed : options.recordsAll });
    },
  };
}

const ALL_READY: Check[] = [
  { item: "shell", ready: true },
  { item: "model", ready: true },
  { item: "packs", ready: true },
  { item: "sync", ready: true },
];

describe("factsFrom", () => {
  it("all four ready checks give keyPack, model, shell and synced true", async () => {
    const calls: string[] = [];
    const facts = await factsFrom(fake({ checks: ALL_READY, recordsAll: 0, recordsConfirmed: 0, calls }), "evergreen")();
    expect(facts).toEqual({ keyPack: true, model: true, shell: true, synced: true, records: 0, confirmed: 0 });
  });

  it("a missing packs item gives keyPack false", async () => {
    const calls: string[] = [];
    const checks: Check[] = [
      { item: "shell", ready: true },
      { item: "model", ready: true },
      { item: "sync", ready: true },
    ];
    const facts = await factsFrom(fake({ checks, recordsAll: 0, recordsConfirmed: 0, calls }), "evergreen")();
    expect(facts.keyPack).toBe(false);
    expect(facts.model).toBe(true);
    expect(facts.shell).toBe(true);
    expect(facts.synced).toBe(true);
  });

  it("the two record counts are mapped and the three calls run in order", async () => {
    const calls: string[] = [];
    const facts = await factsFrom(
      fake({ checks: ALL_READY, recordsAll: 3, recordsConfirmed: 1, calls }),
      "evergreen",
    )();
    expect(facts.records).toBe(3);
    expect(facts.confirmed).toBe(1);
    expect(calls).toEqual(["fieldReadiness:evergreen", "manageRecords:", "manageRecords:confirmed"]);
  });

  it("an error result makes the function throw facts: <code>", async () => {
    const calls: string[] = [];
    const read = factsFrom(
      fake({ checks: ALL_READY, recordsAll: 0, recordsConfirmed: 0, calls, failFieldReadiness: true }),
      "evergreen",
    );
    await expect(read()).rejects.toThrow("facts: module.unavailable");
  });
});
