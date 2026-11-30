import { describe, expect, it } from "vitest";
import { provider } from "../src/provider.js";
import { contract } from "../contract/index.js";
import { moduleContext } from "./support/context.js";

const NAMES = [
  "start_run",
  "record_call",
  "lane_decision",
  "budget_check",
  "cap_check",
  "finish_run",
  "list_runs",
  "proof_report",
  "lane_compare",
  "probe_capabilities",
] as const;

describe("provider", () => {
  it("the provider offers exactly the operations of plans up to 02: " +
    "start_run, record_call, lane_decision, budget_check, cap_check, " +
    "finish_run, list_runs, proof_report, lane_compare, probe_capabilities", () => {
    const offered = Object.keys(provider(moduleContext("runs")).operations).sort();
    expect(offered).toEqual([...NAMES].sort());
  });

  it("every operation of the provider returns a Result for " +
    "the contract's first example", async () => {
    const impl = provider(moduleContext("runs"));
    for (const name of NAMES) {
      const example = contract.operations[name].examples[0];
      const operation = impl.operations[name];
      if (example === undefined || operation === undefined) throw new Error(`missing ${name}`);
      const result = await operation(example.input, moduleContext("runs"));
      expect(result).toHaveProperty("status");
    }
  });
});
