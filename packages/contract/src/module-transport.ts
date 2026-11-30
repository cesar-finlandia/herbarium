import type { Clock, CorrelationSet, PlatformError, Result } from "@fp/kernel";
import { err, makeError, ok } from "@fp/kernel";
import type { ModuleContract } from "./module-contract.js";
import type { ModuleContext } from "./module-scope.js";
import { grantArtifacts } from "./module-scope.js";
import type { CallEnvelope, ModuleCallLogEntry, Transport } from "./module-envelope.js";
import { MODULE_ERROR_CODES, PLATFORM_CALLER } from "./module-envelope.js";

export type OperationHandler = (input: unknown, ctx: ModuleContext) => Promise<Result<unknown>>;

export interface OperationFacts {
  readonly module: string;
  readonly operation: string;
  readonly mutates: boolean;
  readonly requiredAction: string | null;
}

export interface InProcessDeps {
  contracts: Readonly<Record<string, ModuleContract>>;
  operations: Readonly<Record<string, Readonly<Record<string, OperationHandler>>>>;
  healthOf: (module: string) => Promise<Record<string, "up" | "down">>;
  contextOf: (module: string) => ModuleContext;
  edges: ReadonlyMap<string, ReadonlyMap<string, ReadonlySet<string>>>;
  lockHashes: Readonly<Record<string, string>>;
  clock: Clock;
  validationRate: number;
  authorize?: (envelope: CallEnvelope, action: string) => boolean;
  policy?: (envelope: CallEnvelope, facts: OperationFacts, input: unknown) => Promise<null | string> | null | string;
  onRefusal?: (envelope: CallEnvelope, facts: OperationFacts, reason: string) => Promise<void>;
  log: ModuleCallLogEntry[];
}

function failure(
  code: string,
  errorClass: PlatformError["class"],
  userMessage: string,
  operatorDetail: string,
  extra: { retryable?: boolean; cause?: unknown; correlation?: Partial<CorrelationSet> } = {},
): Result<never> {
  return err(
    makeError({
      class: errorClass,
      code,
      userMessage,
      operatorDetail,
      ...extra,
    }),
  );
}

function major(version: string): string {
  return version.split(".")[0] ?? "";
}

export function createInProcessTransport(deps: InProcessDeps): Transport {
  let calls = 0;

  async function refuse(envelope: CallEnvelope, facts: OperationFacts, reason: string): Promise<Result<never>> {
    if (deps.onRefusal !== undefined) {
      try {
        await deps.onRefusal(envelope, facts, reason);
      } catch {
        // the refusal stands even when the audit hook throws
      }
    }
    return failure(
      MODULE_ERROR_CODES.forbidden,
      "authorization",
      "You are not allowed to do that.",
      reason,
    );
  }

  function grantAnswer(envelope: CallEnvelope, result: Result<unknown>): Result<unknown> {
    if (
      (result.status === "ok" || result.status === "degraded") &&
      envelope.callerModule !== PLATFORM_CALLER &&
      deps.edges.has(envelope.callerModule)
    ) {
      grantArtifacts(deps.contextOf(envelope.callerModule), result.value);
    }
    return result;
  }

  return {
    async call(envelope: CallEnvelope, input: unknown): Promise<Result<unknown>> {
      const started = deps.clock.now().getTime();
      calls += 1;
      const seq = deps.log.length + 1;

      const finish = <T>(result: Result<T>): Result<T> => {
        deps.log.push({
          seq,
          kind: "call",
          caller: envelope.callerModule,
          provider: envelope.module,
          operation: envelope.operation,
          outcome: result.status === "error" ? "error" : result.status,
          code: result.status === "error" ? result.error.code : null,
          durationMs: deps.clock.now().getTime() - started,
        });
        return result;
      };

      const contract = deps.contracts[envelope.module];
      if (!contract) {
        return finish(
          failure(
            MODULE_ERROR_CODES.unknownModule,
            "not_found",
            "That module does not exist.",
            `call to unknown module ${envelope.module}`,
          ),
        );
      }

      const spec = contract.operations[envelope.operation];
      if (!spec) {
        return finish(
          failure(
            MODULE_ERROR_CODES.undeclaredOperation,
            "not_found",
            "That operation does not exist.",
            `module ${envelope.module} has no operation ${envelope.operation}`,
          ),
        );
      }

      if (major(envelope.expectedVersion) !== major(contract.version)) {
        return finish(
          failure(
            MODULE_ERROR_CODES.versionMismatch,
            "conflict",
            "The module changed.",
            `caller expects ${envelope.expectedVersion}, module ${envelope.module} is ${contract.version}`,
          ),
        );
      }

      const standard = envelope.operation === "describe" || envelope.operation === "health";
      if (!standard) {
        if (envelope.callerModule === PLATFORM_CALLER) {
          if (spec.exposure !== "product") {
            return finish(
              failure(
                MODULE_ERROR_CODES.undeclaredOperation,
                "authorization",
                "That operation is not exposed to the product.",
                `platform called module-only operation ${envelope.module}.${envelope.operation}`,
              ),
            );
          }
        } else if (!deps.edges.get(envelope.callerModule)?.get(envelope.module)?.has(envelope.operation)) {
          return finish(
            failure(
              MODULE_ERROR_CODES.undeclaredEdge,
              "authorization",
              "This module is not allowed to call that module.",
              `${envelope.callerModule} called ${envelope.module}.${envelope.operation} without an edge`,
            ),
          );
        }
      }

      if (started > envelope.deadlineMs) {
        return finish(
          failure(
            MODULE_ERROR_CODES.deadlineExceeded,
            "budget_exhausted",
            "The call took too long.",
            `deadline ${envelope.deadlineMs} passed before ${envelope.module}.${envelope.operation}`,
            { retryable: false },
          ),
        );
      }

      if (
        spec.requiredAction !== null &&
        deps.authorize !== undefined &&
        !deps.authorize(envelope, spec.requiredAction)
      ) {
        return finish(
          await refuse(
            envelope,
            {
              module: envelope.module,
              operation: envelope.operation,
              mutates: spec.mutates,
              requiredAction: spec.requiredAction,
            },
            `caller ${envelope.callerModule} lacks action ${spec.requiredAction}`,
          ),
        );
      }

      if (!standard && envelope.callerModule !== PLATFORM_CALLER && deps.policy !== undefined) {
        const facts: OperationFacts = {
          module: envelope.module,
          operation: envelope.operation,
          mutates: spec.mutates,
          requiredAction: spec.requiredAction,
        };
        let reason: string | null;
        try {
          reason = await deps.policy(envelope, facts, input);
        } catch (error) {
          reason = error instanceof Error ? error.message : "policy error";
        }
        if (reason !== null) {
          return finish(await refuse(envelope, facts, reason));
        }
      }

      if (envelope.operation === "describe") {
        return finish(
          ok({ module: envelope.module, version: contract.version, contractHash: deps.lockHashes[envelope.module] ?? "unlocked" }),
        );
      }

      if (envelope.operation === "health") {
        const dependencies = await deps.healthOf(envelope.module);
        const ready = Object.values(dependencies).every((value) => value === "up");
        return finish(ok({ ready, dependencies }));
      }

      const rate = deps.validationRate;
      const validate = rate >= 1 || (rate > 0 && calls % Math.round(1 / rate) === 0);
      let value = input;
      if (validate) {
        const parsed = spec.input.safeParse(input);
        if (!parsed.success) {
          const detail = parsed.error.issues
            .slice(0, 3)
            .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
            .join("; ");
          return finish(
            failure(
              MODULE_ERROR_CODES.invalidInput,
              "validation",
              "The input is not valid.",
              `${envelope.module}.${envelope.operation}: ${detail}`,
            ),
          );
        }
        value = parsed.data;
      }

      let result: Result<unknown>;
      try {
        const arg = structuredClone(value);
        const receiver = deps.contextOf(envelope.module);
        grantArtifacts(receiver, value);
        const handler = deps.operations[envelope.module]?.[envelope.operation];
        if (!handler) {
          return finish(
            failure(
              MODULE_ERROR_CODES.undeclaredOperation,
              "internal",
              "That operation is not implemented.",
              `module ${envelope.module} has no handler for ${envelope.operation}`,
            ),
          );
        }
        result = await handler(arg, receiver);
      } catch (error) {
        return finish(
          failure(
            MODULE_ERROR_CODES.internal,
            "internal",
            "Something went wrong.",
            `module ${envelope.module} operation ${envelope.operation} threw: ${
              error instanceof Error ? error.message : String(error)
            }`,
            { correlation: { moduleId: envelope.module } },
          ),
        );
      }

      if (result.status === "error") {
        const declared = Object.keys(spec.errors).some(
          (key) => result.status === "error" && result.error.code === `${envelope.module}.${key}`,
        );
        if (!declared && !result.error.code.startsWith("module.")) {
          return finish(
            failure(
              MODULE_ERROR_CODES.undeclaredError,
              "internal",
              "Something went wrong.",
              `module ${envelope.module} returned undeclared error ${result.error.code}`,
              { cause: result.error },
            ),
          );
        }
        return finish(result);
      }

      if (validate) {
        const parsed = spec.output.safeParse(result.value);
        if (!parsed.success) {
          const detail = parsed.error.issues
            .slice(0, 3)
            .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
            .join("; ");
          return finish(
            failure(
              MODULE_ERROR_CODES.invalidOutput,
              "internal",
              "Something went wrong.",
              `module ${envelope.module} returned an invalid output for ${envelope.operation}: ${detail}`,
            ),
          );
        }
        return finish(
          grantAnswer(
            envelope,
            result.status === "degraded"
              ? { status: "degraded", value: structuredClone(parsed.data), degraded: result.degraded }
              : ok(structuredClone(parsed.data)),
          ),
        );
      }

      return finish(
        grantAnswer(
          envelope,
          result.status === "degraded"
            ? { status: "degraded", value: structuredClone(result.value), degraded: result.degraded }
            : ok(structuredClone(result.value)),
        ),
      );
    },
  };
}
