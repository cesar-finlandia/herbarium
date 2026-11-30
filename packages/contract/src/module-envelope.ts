import type { Result, TenantId, PrincipalId, RunId, StepId, CapabilityId, CorrelationSet } from "@fp/kernel";
import type { BudgetSnapshot } from "./context.js";

export const MODULE_ERROR_CODES = {
  undeclaredEdge: "module.undeclared_edge",
  undeclaredOperation: "module.undeclared_operation",
  unknownModule: "module.unknown_module",
  invalidInput: "module.invalid_input",
  invalidOutput: "module.invalid_output",
  undeclaredError: "module.undeclared_error",
  internal: "module.internal",
  deadlineExceeded: "module.deadline_exceeded",
  forbidden: "module.forbidden",
  foreignEntity: "module.foreign_entity",
  foreignAiRole: "module.foreign_ai_role",
  foreignArtifact: "module.foreign_artifact",
  foreignConfig: "module.foreign_config",
  foreignEvent: "module.foreign_event",
  versionMismatch: "module.version_mismatch",
  startupFailed: "module.startup_failed",
} as const;

export const PLATFORM_CALLER = "platform";

export interface CallEnvelope {
  readonly module: string;
  readonly operation: string;
  readonly callerModule: string;
  readonly tenantId: TenantId;
  readonly principalId: PrincipalId | null;
  readonly runId: RunId;
  readonly stepId: StepId | null;
  readonly capabilityId: CapabilityId;
  readonly correlation: CorrelationSet;
  readonly idempotencyKey: string | null;
  readonly expectedVersion: string;
  readonly deadlineMs: number;
  readonly remainingBudget: BudgetSnapshot | null;
}

export interface Transport {
  call(envelope: CallEnvelope, input: unknown): Promise<Result<unknown>>;
}

export interface ModuleCallLogEntry {
  seq: number;
  kind: "call" | "event";
  caller: string;
  provider: string;
  operation: string;
  outcome: "ok" | "degraded" | "error";
  code: string | null;
  durationMs: number;
}
