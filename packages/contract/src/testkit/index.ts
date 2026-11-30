// @fp/contract/testkit — in-memory harness, no network, no database, no provider (CON-13, PGOV-SOLO-04)
import type { TenantId, ProductId, CapabilityId, RunId, TraceId, ArtifactId, Result } from "@fp/kernel";
import { ok, err, makeError } from "@fp/kernel";
import type { ProductContext, BudgetSnapshot, AiCallResult, ArtifactReference, RetentionClass, CapabilityHandler } from "../index.js";
import type { EventEnvelope } from "@fp/chassis";

export type FixtureAiResponses = Record<string, AiCallResult>;

export function createInMemoryContext<C>(opts: {
  tenantId: TenantId;
  productId: ProductId;
  capabilityId: CapabilityId;
  config: C;
  aiResponses: FixtureAiResponses;
  budget?: BudgetSnapshot;
}): ProductContext<C> {
  const emitted: EventEnvelope[] = [];
  const aiState = new Map<string, AiCallResult>(Object.entries(opts.aiResponses));
  const dbState = new Map<string, Map<string, Record<string, unknown>>>();
  const filesState = new Map<string, Uint8Array>();
  const artifacts = new Map<string, ArtifactReference>();
  const budgetState: BudgetSnapshot = opts.budget ?? { costMicros: 10000000, tokens: 100000, wallClockMs: 300000 };

  const ctx: ProductContext<C> = {
    tenantId: opts.tenantId,
    runId: "run_test_01" as RunId,
    productId: opts.productId,
    capabilityId: opts.capabilityId,
    correlation: {
      traceId: "trace_test_01" as TraceId,
      tenantId: opts.tenantId,
      productId: opts.productId,
      capabilityId: opts.capabilityId,
      releaseVersion: "0.0.0-test",
    },
    step: {
      run: async <T>(name: string, _opts: { retry: { attempts: number; backoffMs: number }; timeoutMs: number; idempotencyKey?: string; cacheable?: boolean }, fn: () => Promise<Result<T>>): Promise<Result<T>> => {
        const seq = emitted.length + 1;
        emitted.push({ stepId: name, status: "started", payload: {}, timestamp: new Date().toISOString(), sequence: seq, degraded: false });
        const result = await fn();
        const status: EventEnvelope["status"] = result.status === "ok" ? "completed" : result.status === "degraded" ? "degraded" : "failed";
        emitted.push({ stepId: name, status, payload: result, timestamp: new Date().toISOString(), sequence: seq + 1, degraded: result.status === "degraded" });
        return result;
      },
    },
    ai: {
      call: async (req) => {
        const fixture = aiState.get(req.role);
        if (!fixture) {
          return err(
            makeError({
              class: "not_found",
              code: "testkit.ai_role_not_found",
              userMessage: "No fixture for AI role.",
              operatorDetail: "createInMemoryContext: no fixture for role=" + req.role,
              retryable: false,
            }),
          );
        }
        budgetState.tokens -= fixture.tokensIn + fixture.tokensOut;
        budgetState.costMicros -= fixture.costMicros;
        return ok(fixture);
      },
      tool: async () => {
        return ok({ output: {}, costMicros: 0 });
      },
    },
    db: {
      insert: async (entity, row) => {
        const id = "id_" + String(dbState.size + 1 + (dbState.get(entity)?.size ?? 0));
        // Emulate the DDL column defaults (NOT NULL DEFAULT now()): rows carry
        // both timestamps even when the provider does not send them.
        const now = new Date().toISOString();
        const enriched: Record<string, unknown> = {
          created_at: now,
          updated_at: now,
          ...row,
          id,
          tenant_id: opts.tenantId,
        };
        let table = dbState.get(entity);
        if (!table) {
          table = new Map();
          dbState.set(entity, table);
        }
        // Ensure unique id even across inserts for same entity
        let uniqueId = id;
        let counter = 1;
        while (table.has(uniqueId)) {
          uniqueId = id + "_" + String(counter++);
        }
        enriched["id"] = uniqueId;
        table.set(uniqueId, enriched);
        return ok({ id: uniqueId });
      },
      select: async (entity, where, selOpts) => {
        const table = dbState.get(entity);
        if (!table) return ok([]);
        let rows = Array.from(table.values());
        for (const [k, v] of Object.entries(where)) {
          rows = rows.filter((r) => r[k] === v);
        }
        if (selOpts?.offset) rows = rows.slice(selOpts.offset);
        if (selOpts?.limit) rows = rows.slice(0, selOpts.limit);
        return ok(rows);
      },
      update: async (entity, where, patch) => {
        const table = dbState.get(entity);
        if (!table) return ok({ updated: 0 });
        let count = 0;
        for (const [, row] of table) {
          let match = true;
          for (const [k, v] of Object.entries(where)) if (row[k] !== v) match = false;
          if (match) {
            Object.assign(row, patch);
            count++;
          }
        }
        return ok({ updated: count });
      },
      delete: async (entity, where) => {
        const table = dbState.get(entity);
        if (!table) return ok({ deleted: 0 });
        let count = 0;
        for (const [id, row] of Array.from(table)) {
          let match = true;
          for (const [k, v] of Object.entries(where)) if (row[k] !== v) match = false;
          if (match) {
            table.delete(id);
            count++;
          }
        }
        return ok({ deleted: count });
      },
    },
    files: {
      put: async (key, body, meta) => {
        const artifactId = ("art_" + String(artifacts.size + 1)) as ArtifactId;
        const ref: ArtifactReference = {
          artifactId,
          tenantId: opts.tenantId,
          productId: opts.productId,
          key,
          contentType: meta.contentType,
          sizeBytes: body.length,
          checksumSha256: "sha256:" + String(body.length).padStart(64, "0").slice(0, 64),
          retentionClass: meta.retentionClass as RetentionClass,
          maxSignedTtlSeconds: 3600,
        };
        filesState.set(key, body);
        artifacts.set(artifactId as string, ref);
        return ok(ref);
      },
      get: async (artifactId) => {
        const ref = artifacts.get(artifactId as string);
        if (!ref) {
          return err(
            makeError({
              class: "not_found",
              code: "testkit.artifact_not_found",
              userMessage: "Artifact not found.",
              operatorDetail: "get:" + String(artifactId),
              retryable: false,
            }),
          );
        }
        const body = filesState.get(ref.key);
        if (!body) {
          return err(
            makeError({
              class: "not_found",
              code: "testkit.file_not_found",
              userMessage: "File not found.",
              operatorDetail: "get:" + String(artifactId),
              retryable: false,
            }),
          );
        }
        return ok(body);
      },
      signedUrl: async (artifactId, ttlSeconds) => {
        if (ttlSeconds < 60 || ttlSeconds > 604800) {
          return err(
            makeError({
              class: "validation",
              code: "testkit.ttl_out_of_range",
              userMessage: "TTL out of range.",
              operatorDetail: "signedUrl ttl=" + String(ttlSeconds),
              retryable: false,
            }),
          );
        }
        if (!artifacts.has(artifactId as string)) {
          return err(
            makeError({
              class: "not_found",
              code: "testkit.artifact_not_found",
              userMessage: "Artifact not found.",
              operatorDetail: "signedUrl:" + String(artifactId),
              retryable: false,
            }),
          );
        }
        return ok("https://test.invalid/files/" + String(artifactId) + "?ttl=" + String(ttlSeconds));
      },
      list: async (prefix) => {
        const res: ArtifactReference[] = [];
        for (const ref of artifacts.values()) if (ref.key.startsWith(prefix)) res.push(ref);
        return ok(res);
      },
    },
    emit: {
      progress: async (stepId, payload) => {
        emitted.push({ stepId, status: "progress", payload, timestamp: new Date().toISOString(), sequence: emitted.length + 1, degraded: false });
      },
      milestone: async (stepId, label, payload) => {
        emitted.push({ stepId, status: "completed", payload: { label, payload }, timestamp: new Date().toISOString(), sequence: emitted.length + 1, degraded: false });
      },
    },
    config: opts.config,
    budget: {
      remaining: async () => ({ ...budgetState }),
    },
    log: {
      debug: () => {},
      info: () => {},
      warn: () => {},
      error: () => {},
    },
    span: {
      start: () => ({ end: () => {} }),
    },
    human: {
      checkpoint: async (req) => {
        return err(
          makeError({
            class: "not_found",
            code: "testkit.checkpoint_not_supported",
            userMessage: "Human checkpoint not supported in test kit.",
            operatorDetail: "checkpoint label=" + req.label,
            retryable: false,
          }),
        );
      },
    },
  };

  Object.defineProperty(ctx, "__emitted", { value: emitted, enumerable: false, writable: false });
  return ctx;
}

export async function runCapabilityOffline<I, O, C>(handler: CapabilityHandler<I, O, C>, input: I, ctx: ProductContext<C>): Promise<Result<O>> {
  try {
    const result = await handler(input, ctx);
    return result;
  } catch (e) {
    return err(
      makeError({
        class: "internal",
        code: "testkit.handler_threw",
        userMessage: "Handler threw.",
        operatorDetail: String(e),
        retryable: false,
      }),
    );
  }
}

export function collectEmittedEvents(ctx: ProductContext<unknown>): EventEnvelope[] {
  const emitted = (ctx as unknown as { __emitted: EventEnvelope[] }).__emitted;
  if (!emitted) return [];
  return [...emitted];
}

export * from "./modular.js";
export * from "./scenario.js";
