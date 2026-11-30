// apps/herbarium/src/host/base-context.ts — the modules' complete context (DP-APP-HOST §5.5).
//
// The product's own caps are the runs module's; the base budget never binds, so it
// answers a budget no run can spend. `emit` does nothing, `log` writes to the console,
// `span.start` returns a span whose `end` does nothing, and the human checkpoint is
// refused: the host never asks a human.
import { err, makeError } from "@fp/kernel";
import type { Result } from "@fp/kernel";
import type { CapabilityId, PrincipalId, ProductId, RunId, TenantId, TraceId } from "@fp/kernel";
import type { AiPort, DbPort, FilesPort, ProductContext } from "@fp/contract";

export interface BaseContextDeps {
  tenantId: string;
  principalId: string | null;
  db: DbPort;
  files: FilesPort;
  ai: AiPort;
  config: Record<string, unknown>;
}

const UNLIMITED = { costMicros: 1000000000, tokens: 1000000000, wallClockMs: 1000000000 };

export function createBaseContext(deps: BaseContextDeps): ProductContext<Record<string, unknown>> {
  return {
    tenantId: deps.tenantId as TenantId,
    runId: "host" as RunId,
    productId: "herbarium" as ProductId,
    capabilityId: "host" as CapabilityId,
    correlation: {
      traceId: "host" as TraceId,
      tenantId: deps.tenantId as TenantId,
      productId: "herbarium" as ProductId,
      capabilityId: "host" as CapabilityId,
      principalId: (deps.principalId ?? undefined) as PrincipalId | undefined,
      releaseVersion: "0.0.0-host",
    },
    step: {
      run: async <T>(_name: string, _opts: { retry: { attempts: number; backoffMs: number }; timeoutMs: number; idempotencyKey?: string; cacheable?: boolean }, fn: () => Promise<Result<T>>): Promise<Result<T>> => fn(),
    },
    ai: deps.ai,
    db: deps.db,
    files: deps.files,
    emit: {
      progress: async () => {},
      milestone: async () => {},
    },
    config: deps.config,
    budget: {
      remaining: async () => ({ ...UNLIMITED }),
    },
    log: {
      debug: (msg, fields) => console.debug(msg, fields),
      info: (msg, fields) => console.info(msg, fields),
      warn: (msg, fields) => console.warn(msg, fields),
      error: (msg, fields) => console.error(msg, fields),
    },
    span: {
      start: () => ({ end: () => {} }),
    },
    human: {
      checkpoint: async <T>(): Promise<Result<T>> =>
        err(
          makeError({
            class: "validation",
            code: "host.no_human",
            userMessage: "Nobody can be asked from here.",
            operatorDetail: "createBaseContext: human.checkpoint refused",
            retryable: false,
          }),
        ),
    },
  };
}
