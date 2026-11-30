import { describe, expect, it } from "vitest";
import { ok } from "@fp/kernel";
import { provider } from "../src/provider.js";
import { contract } from "../contract/index.js";
import { moduleContext } from "./support/context.js";

const NAMES = [
  "get_settings",
  "set_settings",
  "set_caps",
  "request_export",
  "request_deletion",
  "set_operator_flag",
  "spend_summary",
  "account_profile",
  "operator_flags",
] as const;

describe("provider", () => {
  it("the provider offers exactly the operations of plans up to 01: get_settings, set_settings, set_caps, request_export, request_deletion, set_operator_flag, spend_summary, account_profile, operator_flags", () => {
    expect(Object.keys(provider(moduleContext("settings")).operations).sort()).toEqual([...NAMES].sort());
  });

  it("every operation of the provider returns a Result for the contract's first example", async () => {
    const ctx = moduleContext("settings", {
      runs: { operations: { list_runs: async () => ok({ items: [], nextCursor: "" }) } },
      circle: { operations: { circle_count: async () => ok({ circles: 0 }) } },
    });
    const impl = provider(ctx);
    for (const name of NAMES) {
      const example = contract.operations[name].examples[0];
      const operation = impl.operations[name];
      if (example === undefined || operation === undefined) throw new Error(`missing ${name}`);
      expect(await operation(example.input, ctx)).toHaveProperty("status");
    }
  });
});
