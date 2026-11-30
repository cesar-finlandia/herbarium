// @fp/contract agent-plan — AgentPlan, AgentPlanStep, AgentPlanner (contract #27).
//
// DP-AGENT §4.3 defined the seam and shipped one implementation (`deterministicPlanner`).
// DP-AGENT-PLANNER §C moves the *types* here so both sides of the seam can share them:
// `@fp/ai-gateway` must not import `@fp/ui` (no such edge exists, and creating one would be
// a cycle through `@fp/contract`), and the browser must not import the gateway. The contract
// package is the one place both sides may already reach.
//
// The shape is byte-identical to the `@fp/ui` original: `AgentPlan { steps, reply }`,
// `AgentPlanStep { toolName, input, rationale }`, `AgentPlanner` taking
// `{ message, tools, history }`. Nothing downstream — confirmation, execution, audit,
// rendering — can tell which planner produced a plan (`AGP-01`).

import { z } from "zod";

export interface AgentPlanStep {
  toolName: string;
  input: unknown;
  /** Why the planner chose this, shown to the user before anything runs. */
  rationale: string;
}

export interface AgentPlan {
  steps: AgentPlanStep[];
  /** Shown when there are no steps — the honest "I cannot do that here" answer. */
  reply: string;
}

export type AgentPlanner = (input: {
  message: string;
  tools: import("./webmcp.js").AgentToolDescriptor[];
  history: { role: "user" | "assistant"; text: string }[];
}) => Promise<AgentPlan>;

export const AgentPlanStepSchema = z.object({
  toolName: z.string().min(1).max(80),
  input: z.unknown(),
  rationale: z.string().min(1).max(2000),
});

export const AgentPlanSchema = z.object({
  // No `.max(5)` here by design: a model that returns more steps than the turn allows is
  // truncated server-side to `maxSteps` (`AGP-07`, TEST_PLAN 14-22), not rejected. The
  // generous ceiling only bounds the wire shape itself.
  steps: z.array(AgentPlanStepSchema).max(10),
  reply: z.string().max(5000),
}) as unknown as z.ZodType<AgentPlan>;
