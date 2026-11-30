import { z } from "zod";
import type { ErrorClass } from "@fp/kernel";
import type { SizeBand } from "./topology.js";
import type { JsonSchema } from "./jsonschema.js";

export type ErrorSpec = { class: ErrorClass; retryable: boolean; meaning: string };
export type Idempotency = { kind: "none" } | { kind: "natural" } | { kind: "key"; fields: string[] };
export type Compensation = { operation: string } | { none: string };
export type ListSpec = {
  pagination: "cursor" | "offset";
  defaultLimit: number;
  maxLimit: number;
  ordering: string;
};

export interface OperationSpec<I extends z.ZodTypeAny = z.ZodTypeAny, O extends z.ZodTypeAny = z.ZodTypeAny> {
  summary: string;
  input: I;
  output: O;
  errors: Record<string, ErrorSpec>;
  mutates: boolean;
  idempotency: Idempotency;
  compensation: Compensation | null;
  requiredAction: string | null;
  list: ListSpec | null;
  latencyMs: { p50: number; p95: number; max: number };
  mode: "sync" | "start-and-event";
  completionEvent: string | null;
  usesAi: boolean;
  costMicros: number | null;
  exposure: "module" | "product";
  size: SizeBand;
  needs: string[];
  fieldNeeds: Record<string, string[]>;
  pre: string;
  post: string;
  examples: { name: string; input: z.input<I>; output: z.output<O> }[];
  errorExamples: Record<string, { input: z.input<I> }>;
  since: string;
  deprecated: { replacement: string; removeWhen: string } | null;
}

export interface EventSpec<P extends z.ZodTypeAny = z.ZodTypeAny> {
  summary: string;
  payload: P;
  orderingKey: string;
  examples: z.input<P>[];
  needs: string[];
  since: string;
  deprecated: { replacement: string; removeWhen: string } | null;
}

export interface ModuleContractInput<Ops extends Record<string, OperationSpec>, Evs extends Record<string, EventSpec>> {
  module: string;
  version: string;
  operations: Ops;
  events: Evs;
}

/** The two operations every contract has. Authors never write them. */
export interface StandardOperations {
  describe: OperationSpec<
    z.ZodObject<{}>,
    z.ZodObject<{ module: z.ZodString; version: z.ZodString; contractHash: z.ZodString }>
  >;
  health: OperationSpec<
    z.ZodObject<{}>,
    z.ZodObject<{ ready: z.ZodBoolean; dependencies: z.ZodRecord<z.ZodString, z.ZodEnum<["up", "down"]>> }>
  >;
}
export const STANDARD_OPERATION_NAMES: readonly ["describe", "health"] = ["describe", "health"];

export interface ModuleContract<
  Ops extends Record<string, OperationSpec> = Record<string, OperationSpec>,
  Evs extends Record<string, EventSpec> = Record<string, EventSpec>,
> {
  readonly module: string;
  readonly version: string;
  readonly operations: Readonly<Ops & StandardOperations>;
  readonly events: Readonly<Evs>;
}

export class ModuleContractError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(issues.join("; "));
    this.name = "ModuleContractError";
    this.issues = issues;
  }
}

const MODULE_ID_REGEX = /^[a-z][a-z0-9-]{2,31}$/;
const VERSION_REGEX = /^[0-9]+\.[0-9]+\.[0-9]+$/;
const NAME_REGEX = /^[a-z][a-z0-9_]{1,47}$/;

const DESCRIBE_OP: StandardOperations["describe"] = {
  summary: "",
  input: z.object({}),
  output: z.object({ module: z.string(), version: z.string(), contractHash: z.string() }),
  errors: {},
  mutates: false,
  idempotency: { kind: "natural" },
  compensation: null,
  requiredAction: null,
  list: null,
  latencyMs: { p50: 1, p95: 5, max: 50 },
  mode: "sync",
  completionEvent: null,
  usesAi: false,
  costMicros: null,
  exposure: "module",
  size: "XS",
  needs: [],
  fieldNeeds: {},
  pre: "none",
  post: "none",
  examples: [{ name: "default", input: {}, output: { module: "example", version: "1.0.0", contractHash: "0" } }],
  errorExamples: {},
  since: "1.0.0",
  deprecated: null,
};

const HEALTH_OP: StandardOperations["health"] = {
  summary: "",
  input: z.object({}),
  output: z.object({ ready: z.boolean(), dependencies: z.record(z.enum(["up", "down"])) }),
  errors: {},
  mutates: false,
  idempotency: { kind: "natural" },
  compensation: null,
  requiredAction: null,
  list: null,
  latencyMs: { p50: 1, p95: 5, max: 50 },
  mode: "sync",
  completionEvent: null,
  usesAi: false,
  costMicros: null,
  exposure: "module",
  size: "XS",
  needs: [],
  fieldNeeds: {},
  pre: "none",
  post: "none",
  examples: [{ name: "default", input: {}, output: { ready: true, dependencies: {} } }],
  errorExamples: {},
  since: "1.0.0",
  deprecated: null,
};

function payloadShapeOf(payload: z.ZodTypeAny): Record<string, z.ZodTypeAny> | null {
  if (!(payload instanceof z.ZodObject)) return null;
  return payload.shape as Record<string, z.ZodTypeAny>;
}

export function defineModuleContract<
  const Ops extends Record<string, OperationSpec>,
  const Evs extends Record<string, EventSpec>,
>(input: ModuleContractInput<Ops, Evs>): ModuleContract<Ops, Evs> {
  const issues: string[] = [];

  if (!MODULE_ID_REGEX.test(input.module)) {
    issues.push(`module id "${input.module}" is invalid`);
  }
  if (!VERSION_REGEX.test(input.version)) {
    issues.push(`version "${input.version}" is not semver`);
  }

  for (const [name, operation] of Object.entries(input.operations)) {
    if (!NAME_REGEX.test(name)) {
      issues.push(`operation "${name}" is invalid`);
    }
    if (name === "describe" || name === "health") {
      issues.push(`operation "${name}" is reserved`);
    }
    for (const key of Object.keys(operation.errors)) {
      if (!NAME_REGEX.test(key)) {
        issues.push(`operation "${name}" error "${key}" is invalid`);
      }
    }
    if (operation.mutates === true && operation.compensation === null) {
      issues.push(`operation "${name}" mutates but has no compensation`);
    }
    if (operation.mutates === false && operation.idempotency.kind !== "natural") {
      issues.push(`operation "${name}" is a read but its idempotency is not natural`);
    }
    if (operation.compensation !== null && "operation" in operation.compensation) {
      if (!(operation.compensation.operation in input.operations)) {
        issues.push(`operation "${name}" compensation names unknown operation "${operation.compensation.operation}"`);
      }
    }
    if (operation.mode === "start-and-event") {
      if (operation.completionEvent === null) {
        issues.push(`operation "${name}" is start-and-event without completionEvent`);
      } else if (!(operation.completionEvent in input.events)) {
        issues.push(`operation "${name}" completionEvent "${operation.completionEvent}" is not an event`);
      }
    } else if (operation.completionEvent !== null) {
      issues.push(`operation "${name}" is sync but has a completionEvent`);
    }
    const { p50, p95, max } = operation.latencyMs;
    if (![p50, p95, max].every((value) => Number.isInteger(value) && value >= 1)) {
      issues.push(`operation "${name}" latency values must be integers >= 1`);
    } else if (!(p50 <= p95 && p95 <= max)) {
      issues.push(`operation "${name}" latency must satisfy p50 <= p95 <= max`);
    }
  }

  for (const [name, event] of Object.entries(input.events)) {
    if (!NAME_REGEX.test(name)) {
      issues.push(`event "${name}" is invalid`);
    }
    const shape = payloadShapeOf(event.payload);
    if (shape === null) {
      issues.push(`event "${name}" payload must be an object`);
    } else if (!Object.prototype.hasOwnProperty.call(shape, event.orderingKey)) {
      issues.push(`event "${name}" orderingKey "${event.orderingKey}" is not a payload field`);
    }
  }

  if (issues.length > 0) {
    throw new ModuleContractError(issues);
  }

  return Object.freeze({
    module: input.module,
    version: input.version,
    operations: Object.freeze({ ...input.operations, describe: DESCRIBE_OP, health: HEALTH_OP }),
    events: Object.freeze({ ...input.events }),
  });
}

/** The canonical, JSON-only form of a contract. Locked and hashed by DP-MOD-CHANGE-CONTROL. */
export interface ContractDocument {
  schema: 1;
  module: string;
  version: string;
  operations: Record<string, ContractOperationDoc>;
  events: Record<string, ContractEventDoc>;
  rulesHash: string | null;
}

export interface ContractOperationDoc {
  summary: string;
  input: JsonSchema;
  output: JsonSchema;
  errors: Record<string, ErrorSpec & { code: string }>;
  mutates: boolean;
  idempotency: Idempotency;
  compensation: Compensation | null;
  requiredAction: string | null;
  list: ListSpec | null;
  latencyMs: { p50: number; p95: number; max: number };
  mode: "sync" | "start-and-event";
  completionEvent: string | null;
  usesAi: boolean;
  costMicros: number | null;
  exposure: "module" | "product";
  size: SizeBand;
  needs: string[];
  fieldNeeds: Record<string, string[]>;
  pre: string;
  post: string;
  examples: { name: string; input: unknown; output: unknown }[];
  errorExamples: Record<string, { input: unknown }>;
  since: string;
  deprecated: { replacement: string; removeWhen: string } | null;
}

export interface ContractEventDoc {
  summary: string;
  payload: JsonSchema;
  orderingKey: string;
  examples: unknown[];
  needs: string[];
  since: string;
  deprecated: { replacement: string; removeWhen: string } | null;
}
