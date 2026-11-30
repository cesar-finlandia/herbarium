// @fp/contract evaluation — EvalSuiteDeclaration, ScorerRef, EvaluationCase, EvaluationResult (contracts #37, #38 via D-BND-03)
import { z } from "zod";
import type { CapabilityId, ProductId } from "@fp/kernel";

export interface ScorerRef {
  scorerId: string;
  weight: number;
  config?: Record<string, unknown>;
}

export interface EvalSuiteDeclaration {
  casesDir: string;
  scorers: ScorerRef[];
  thresholds: { overall: number; perScorer: Record<string, number>; noRegression: boolean };
  costBudgetMicros: number;
  latencyBudgetMs: number;
}

export interface EvaluationCase {
  caseId: string;
  productId: ProductId;
  capabilityId: CapabilityId;
  input: unknown;
  fixtures: string;
  configOverride?: Record<string, unknown>;
  expected: {
    schemaValid: boolean;
    requiredGroundings: string[];
    forbiddenPatterns: string[];
    semanticAssertions: string[];
    invariants: string[];
  };
  scorers: ScorerRef[];
  costBudgetMicros: number;
  latencyBudgetMs: number;
  origin: "authored" | "promoted_from_failure";
}

export interface EvaluationResult {
  suiteRunId: string;
  productId: ProductId;
  standardVersion: string;
  perCase: { caseId: string; scores: Record<string, number>; passed: boolean; costMicros: number; latencyMs: number }[];
  aggregate: number;
  thresholds: { overall: number; perScorer: Record<string, number> };
  verdict: "pass" | "fail";
  comparisonToPrevious?: { previousAggregate: number; delta: number };
  measuredCostMicros: number;
  measuredLatencyMs: number;
  modelVersions: Record<string, string>;
  promptVersions: Record<string, string>;
}

export const ScorerRefSchema = z.object({
  scorerId: z.string().min(1),
  weight: z.number().min(0).max(1),
  config: z.record(z.unknown()).optional(),
});

export const EvalSuiteDeclarationSchema = z.object({
  casesDir: z.string().min(1),
  scorers: z.array(ScorerRefSchema).min(1),
  thresholds: z.object({
    overall: z.number().min(0).max(1),
    perScorer: z.record(z.number().min(0).max(1)),
    noRegression: z.boolean(),
  }),
  costBudgetMicros: z.number().int().min(0),
  latencyBudgetMs: z.number().int().min(0),
});

export const EvaluationCaseSchema = z.object({
  caseId: z.string().regex(/^[a-z0-9][a-z0-9_-]{2,63}$/),
  productId: z.string().min(1),
  capabilityId: z.string().min(1),
  input: z.unknown(),
  fixtures: z.string().min(1),
  configOverride: z.record(z.unknown()).optional(),
  expected: z.object({
    schemaValid: z.boolean(),
    requiredGroundings: z.array(z.string()),
    forbiddenPatterns: z.array(z.string()),
    semanticAssertions: z.array(z.string()),
    invariants: z.array(z.string()),
  }),
  scorers: z.array(ScorerRefSchema),
  costBudgetMicros: z.number().int().min(0),
  latencyBudgetMs: z.number().int().min(0),
  origin: z.enum(["authored", "promoted_from_failure"]),
});

export const EvaluationResultSchema = z.object({
  suiteRunId: z.string().min(1),
  productId: z.string().min(1),
  standardVersion: z.string().min(1),
  perCase: z.array(
    z.object({
      caseId: z.string().min(1),
      scores: z.record(z.number().min(0).max(1)),
      passed: z.boolean(),
      costMicros: z.number().int().min(0),
      latencyMs: z.number().int().min(0),
    }),
  ),
  aggregate: z.number().min(0).max(1),
  thresholds: z.object({
    overall: z.number().min(0).max(1),
    perScorer: z.record(z.number().min(0).max(1)),
  }),
  verdict: z.enum(["pass", "fail"]),
  comparisonToPrevious: z.object({
    previousAggregate: z.number().min(0).max(1),
    delta: z.number(),
  }).optional(),
  measuredCostMicros: z.number().int().min(0),
  measuredLatencyMs: z.number().int().min(0),
  modelVersions: z.record(z.string()),
  promptVersions: z.record(z.string()),
});
