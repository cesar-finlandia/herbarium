import type { ModuleContext, ProviderFactory, ProviderImpl } from "@fp/contract";
import { budgetCheck } from "./op-budget-check.js";
import { capCheck } from "./op-cap-check.js";
import { finishRun } from "./op-finish-run.js";
import { laneDecision } from "./op-lane-decision.js";
import { laneCompare } from "./op-lane-compare.js";
import { listRuns } from "./op-list-runs.js";
import { probeCapabilities } from "./op-probe-capabilities.js";
import { proofReport } from "./op-proof-report.js";
import { recordCall } from "./op-record-call.js";
import { startRun } from "./op-start-run.js";

export const provider: ProviderFactory = (ctx: ModuleContext): ProviderImpl => ({
  operations: {
    start_run: (input, invocation) => startRun(invocation ?? ctx, input as never),
    record_call: (input, invocation) => recordCall(invocation ?? ctx, input as never),
    lane_decision: (input, invocation) => laneDecision(invocation ?? ctx, input as never),
    budget_check: (input, invocation) => budgetCheck(invocation ?? ctx, input as never),
    cap_check: (input, invocation) => capCheck(invocation ?? ctx, input as never),
    finish_run: (input, invocation) => finishRun(invocation ?? ctx, input as never),
    list_runs: (input, invocation) => listRuns(invocation ?? ctx, input as never),
    proof_report: (input, invocation) => proofReport(invocation ?? ctx, input as never),
    lane_compare: (input, invocation) => laneCompare(invocation ?? ctx, input as never),
    probe_capabilities: (input, invocation) => probeCapabilities(invocation ?? ctx, input as never),
  },
});
