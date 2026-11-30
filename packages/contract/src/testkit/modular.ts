import type { CapabilityId, Clock, ProductId, Result, TenantId } from "@fp/kernel";
import { err, makeError, ok } from "@fp/kernel";
import type { ModuleContract, OperationSpec } from "../module-contract.js";
import type { ProviderImpl } from "../module-host.js";
import type { ModuleContext } from "../module-scope.js";
import { createInMemoryContext } from "./index.js";

export interface DoubleOptions {
  scenario?: Record<string, string>;
  fail?: Record<string, string>;
  latencyMs?: Record<string, number>;
  clock?: Clock;
}

export interface ContractDouble extends ProviderImpl {
  configure(update: Partial<DoubleOptions>): void;
  reset(): void;
}

export interface ConformanceRule {
  id: string;
  operation: string;
  description: string;
  run(provider: ProviderImpl, ctx: ModuleContext): Promise<void>;
}

export interface ConformanceCase {
  id: string;
  kind: "example" | "error" | "rule";
  operation: string;
  ok: boolean;
  detail: string;
}

export interface ConformanceReport {
  module: string;
  cases: ConformanceCase[];
  passed: number;
  failed: number;
  operationsCovered: number;
  operationsTotal: number;
  errorsCovered: number;
  errorsTotal: number;
}

export interface ConformanceOptions {
  rules?: ConformanceRule[];
  setup?: (provider: ProviderImpl, ctx: ModuleContext) => Promise<void>;
  aiResponses?: Record<string, import("../context.js").AiCallResult>;
  dependencies?: Record<string, ProviderImpl>;
  prepare?: (caseId: string, dependencies: Record<string, ProviderImpl>) => void | Promise<void>;
}

function checkOptions(contract: ModuleContract, options: DoubleOptions): void {
  const operations = contract.operations as Record<string, OperationSpec>;
  for (const [operation, name] of Object.entries(options.scenario ?? {})) {
    const spec = operations[operation];
    if (!spec || !spec.examples.some((example) => example.name === name)) {
      throw new Error(`double: ${operation} has no example ${name}`);
    }
  }
  for (const [operation, key] of Object.entries(options.fail ?? {})) {
    const spec = operations[operation];
    if (!spec || !(key in spec.errors)) {
      throw new Error(`double: ${operation} declares no error ${key}`);
    }
  }
}

function copyOptions(options: DoubleOptions): DoubleOptions {
  const copy: DoubleOptions = {};
  if (options.scenario !== undefined) copy.scenario = { ...options.scenario };
  if (options.fail !== undefined) copy.fail = { ...options.fail };
  if (options.latencyMs !== undefined) copy.latencyMs = { ...options.latencyMs };
  if (options.clock !== undefined) copy.clock = options.clock;
  return copy;
}

export function createContractDouble(contract: ModuleContract, options: DoubleOptions = {}): ContractDouble {
  checkOptions(contract, options);
  const original = copyOptions(options);
  let current = copyOptions(options);
  const operations = contract.operations as Record<string, OperationSpec>;

  const provider: ContractDouble = {
    operations: {},
    configure(update) {
      const candidate = copyOptions(current);
      if (update.scenario !== undefined) candidate.scenario = { ...update.scenario };
      if (update.fail !== undefined) candidate.fail = { ...update.fail };
      if (update.latencyMs !== undefined) candidate.latencyMs = { ...update.latencyMs };
      if (update.clock !== undefined) candidate.clock = update.clock;
      checkOptions(contract, candidate);
      current = candidate;
    },
    reset() {
      current = copyOptions(original);
    },
  };

  for (const [operation, spec] of Object.entries(operations)) {
    if (operation === "describe" || operation === "health") continue;
    provider.operations[operation] = async (input: unknown): Promise<Result<unknown>> => {
      const parsed = spec.input.safeParse(input);
      if (!parsed.success) {
        return err(
          makeError({
            class: "validation",
            code: `${contract.module}.invalid_input`,
            userMessage: "The input is not valid.",
            operatorDetail: `double: ${operation} input`,
            retryable: false,
          }),
        );
      }
      const failure = current.fail?.[operation];
      if (failure !== undefined) {
        const error = spec.errors[failure];
        if (error) {
          return err(
            makeError({
              class: error.class,
              code: `${contract.module}.${failure}`,
              userMessage: error.meaning,
              operatorDetail: "double: injected " + failure,
              retryable: error.retryable,
            }),
          );
        }
      }
      const name = current.scenario?.[operation];
      const example = name === undefined ? spec.examples[0] : spec.examples.find((entry) => entry.name === name);
      if (!example) throw new Error(`double: ${operation} has no example ${String(name)}`);
      const latency = current.latencyMs?.[operation];
      if (current.clock && latency !== undefined) await current.clock.sleep(latency);
      return ok(structuredClone(example.output));
    };
  }

  return provider;
}

export async function runConformance(
  contract: ModuleContract,
  makeProvider: (ctx: ModuleContext) => ProviderImpl,
  options: ConformanceOptions = {},
): Promise<ConformanceReport> {
  const dependencies = options.dependencies ?? {};
  const base = createInMemoryContext({
    tenantId: "tenant-conf" as TenantId,
    productId: "product-conf" as ProductId,
    capabilityId: "capability-conf" as CapabilityId,
    config: {},
    aiResponses: options.aiResponses ?? {},
  });
  const ctx = {
    ...base,
    module: contract.module,
    correlation: { ...base.correlation, moduleId: contract.module },
    client: (clientContract: ModuleContract) =>
      new Proxy({}, {
        get(_target, property) {
          if (typeof property !== "string") return undefined;
          return async (input: unknown) => {
            const dependency = dependencies[clientContract.module];
            if (!dependency) {
              throw new Error(`conformance: no dependency double for ${clientContract.module}`);
            }
            const handler = dependency.operations[property];
            if (!handler) {
              throw new Error(`conformance: dependency ${clientContract.module} has no operation ${property}`);
            }
            return handler(structuredClone(input), ctx as unknown as ModuleContext);
          };
        },
      }),
    publish: async () => ok({ delivered: 0, failed: 0 }),
  } as unknown as ModuleContext;

  const provider = makeProvider(ctx);
  if (options.setup) await options.setup(provider, ctx);

  const cases: ConformanceCase[] = [];
  const coveredOperations = new Set<string>();
  const coveredErrors = new Set<string>();

  async function record(
    id: string,
    kind: ConformanceCase["kind"],
    operation: string,
    action: () => Promise<{ ok: boolean; detail: string }>,
  ): Promise<{ ok: boolean; detail: string }> {
    for (const dependency of Object.values(dependencies)) {
      const resettable = dependency as ProviderImpl & { reset?: () => void };
      if (typeof resettable.reset === "function") resettable.reset();
    }
    await options.prepare?.(id, dependencies);
    let outcome: { ok: boolean; detail: string };
    try {
      outcome = await action();
    } catch (error) {
      outcome = { ok: false, detail: error instanceof Error ? error.message : String(error) };
    }
    cases.push({ id, kind, operation, ok: outcome.ok, detail: outcome.detail });
    return outcome;
  }

  const operations = Object.entries(contract.operations as Record<string, OperationSpec>).filter(
    ([name]) => name !== "describe" && name !== "health",
  );

  for (const [operation, spec] of operations) {
    for (const example of spec.examples) {
      const id = `${contract.module}.${operation}#example:${example.name}`;
      const outcome = await record(id, "example", operation, async () => {
        const handler = provider.operations[operation];
        if (!handler) return { ok: false, detail: `provider has no operation ${operation}` };
        const result = await handler(structuredClone(example.input), ctx);
        if (result.status === "error") {
          return { ok: false, detail: result.error.code };
        }
        const parsed = spec.output.safeParse(result.value);
        if (!parsed.success) {
          const issue = parsed.error.issues[0];
          return {
            ok: false,
            detail: issue ? `${issue.path.join(".")}: ${issue.message}` : "output is not valid",
          };
        }
        return { ok: true, detail: "" };
      });
      if (outcome.ok) coveredOperations.add(operation);
    }

    for (const [key, example] of Object.entries(spec.errorExamples)) {
      const id = `${contract.module}.${operation}#error:${key}`;
      const outcome = await record(id, "error", operation, async () => {
        const handler = provider.operations[operation];
        if (!handler) return { ok: false, detail: `provider has no operation ${operation}` };
        const expected = spec.errors[key];
        if (!expected) return { ok: false, detail: `contract declares no error ${key}` };
        const result = await handler(structuredClone(example.input), ctx);
        if (result.status !== "error") return { ok: false, detail: `returned ${result.status}` };
        if (result.error.code !== `${contract.module}.${key}`) {
          return { ok: false, detail: `code ${result.error.code}` };
        }
        if (result.error.class !== expected.class) {
          return { ok: false, detail: `class ${result.error.class}` };
        }
        if (result.error.retryable !== expected.retryable) {
          return { ok: false, detail: `retryable ${String(result.error.retryable)}` };
        }
        return { ok: true, detail: "" };
      });
      if (outcome.ok) coveredErrors.add(`${operation}.${key}`);
    }
  }

  for (const rule of options.rules ?? []) {
    await record(`${contract.module}.rule:${rule.id}`, "rule", rule.operation, async () => {
      await rule.run(provider, ctx);
      return { ok: true, detail: "" };
    });
  }

  const errorsTotal = operations.reduce((total, [, spec]) => total + Object.keys(spec.errors).length, 0);
  return {
    module: contract.module,
    cases,
    passed: cases.filter((entry) => entry.ok).length,
    failed: cases.filter((entry) => !entry.ok).length,
    operationsCovered: operations.filter(([operation]) => coveredOperations.has(operation)).length,
    operationsTotal: operations.length,
    errorsCovered: coveredErrors.size,
    errorsTotal,
  };
}

export function formatConformance(report: ConformanceReport): string[] {
  const lines = report.cases.map((entry) =>
    entry.ok ? `ok ${entry.id}` : `FAIL ${entry.id} ${entry.detail}`,
  );
  lines.push(
    `conformance ${report.module}: ${report.passed} passed, ${report.failed} failed, operations ${report.operationsCovered}/${report.operationsTotal}, errors ${report.errorsCovered}/${report.errorsTotal}`,
  );
  return lines;
}
