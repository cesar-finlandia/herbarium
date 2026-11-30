import type { Clock, Result } from "@fp/kernel";
import { err, makeError, ok, systemClock } from "@fp/kernel";
import type { Topology } from "./topology.js";
import type { ModuleContract } from "./module-contract.js";
import type { ProductContext } from "./context.js";
import type { ModuleContext } from "./module-scope.js";
import { createModuleContext, grantArtifacts } from "./module-scope.js";
import type { ModuleClient } from "./module-client.js";
import { createModuleClient } from "./module-client.js";
import type { CallEnvelope, ModuleCallLogEntry } from "./module-envelope.js";
import { MODULE_ERROR_CODES } from "./module-envelope.js";
import type { EventSink } from "./module-events.js";
import { inMemoryEventSink } from "./module-events.js";
import type { OperationFacts, OperationHandler } from "./module-transport.js";
import { createInProcessTransport } from "./module-transport.js";

export type { OperationFacts } from "./module-transport.js";

export interface ProviderImpl {
  operations: Record<string, (input: any, ctx: ModuleContext) => Promise<Result<any>>>;
  handlers?: Record<string, (payload: any, ctx: ModuleContext) => Promise<Result<void>>>;
  health?: (ctx: ModuleContext) => Promise<Record<string, "up" | "down">>;
}

export type ProviderFactory = (ctx: ModuleContext) => ProviderImpl;

export interface ModuleHostOptions {
  topology: Topology;
  contracts: Record<string, ModuleContract>;
  providers: Record<string, ProviderFactory>;
  base: ProductContext<unknown>;
  clock?: Clock;
  validationRate?: number;
  authorize?: (envelope: CallEnvelope, action: string) => boolean;
  policy?: (envelope: CallEnvelope, facts: OperationFacts, input: unknown) => Promise<null | string> | null | string;
  onRefusal?: (envelope: CallEnvelope, facts: OperationFacts, reason: string) => Promise<void>;
  lockHashes?: Record<string, string>;
  eventSink?: EventSink;
}

export interface ModuleHost {
  start(): Result<{ modules: number }>;
  contextOf(module: string): ModuleContext;
  client<K extends ModuleContract>(callerModule: string, contract: K): ModuleClient<K>;
  callLog(): readonly ModuleCallLogEntry[];
  edgesTraversed(): [string, string][];
}

export function createModuleHost(options: ModuleHostOptions): ModuleHost {
  const clock = options.clock ?? systemClock;
  const validationRate = options.validationRate ?? 1;
  const eventSink = options.eventSink ?? inMemoryEventSink;
  const log: ModuleCallLogEntry[] = [];
  const moduleById = new Map(options.topology.modules.map((decl) => [decl.id, decl]));

  const edges = new Map<string, Map<string, Set<string>>>();
  for (const decl of options.topology.modules) {
    const providers = new Map<string, Set<string>>();
    for (const edge of decl.consumes) {
      providers.set(edge.module, new Set(edge.operations));
    }
    edges.set(decl.id, providers);
  }

  const contexts = new Map<string, ModuleContext>();
  const instances = new Map<string, ProviderImpl>();

  function providerOf(module: string): ProviderImpl {
    const existing = instances.get(module);
    if (existing) return existing;
    const factory = options.providers[module];
    const provider = factory ? factory(contextOf(module)) : { operations: {} };
    instances.set(module, provider);
    return provider;
  }

  function contextOf(module: string): ModuleContext {
    const existing = contexts.get(module);
    if (existing) return existing;
    const decl = moduleById.get(module);
    if (!decl) throw new Error(`module ${module} is not in the topology`);
    const context = createModuleContext(
      options.base,
      { module, entities: decl.entities, configKeys: decl.configKeys, aiRoles: decl.aiRoles },
      {
        client: (contract) => createModuleClient(contract, binding(module)),
        publish: (event, payload) => publishFrom(module, event, payload),
      },
    );
    contexts.set(module, context);
    return context;
  }

  function binding(callerModule: string): {
    callerModule: string;
    transport: ReturnType<typeof createInProcessTransport>;
    envelopeFor: (
      provider: string,
      operation: string,
      expectedVersion: string,
      idempotencyKey: string | null,
    ) => Promise<CallEnvelope>;
  } {
    return {
      callerModule,
      transport,
      envelopeFor: async (provider, operation, expectedVersion, idempotencyKey) => {
        const base = options.base;
        const budget = await base.budget.remaining();
        return {
          module: provider,
          operation,
          callerModule,
          tenantId: base.tenantId,
          principalId: base.correlation.principalId ?? null,
          runId: base.runId,
          stepId: base.correlation.stepId ?? null,
          capabilityId: base.capabilityId,
          correlation: { ...base.correlation, moduleId: provider },
          idempotencyKey,
          expectedVersion,
          deadlineMs: clock.now().getTime() + budget.wallClockMs,
          remainingBudget: budget,
        };
      },
    };
  }

  const operations = new Proxy({} as Record<string, Record<string, OperationHandler>>, {
    get(_target, module) {
      if (typeof module !== "string") return undefined;
      return providerOf(module).operations;
    },
  });

  const transport = createInProcessTransport({
    contracts: options.contracts,
    operations,
    healthOf: async (module) => {
      const provider = providerOf(module);
      return provider.health ? provider.health(contextOf(module)) : {};
    },
    contextOf,
    edges,
    lockHashes: options.lockHashes ?? {},
    clock,
    validationRate,
    ...(options.authorize ? { authorize: options.authorize } : {}),
    ...(options.policy ? { policy: options.policy } : {}),
    ...(options.onRefusal ? { onRefusal: options.onRefusal } : {}),
    log,
  });

  async function publishFrom(
    publisher: string,
    event: string,
    payload: unknown,
  ): Promise<Result<{ delivered: number; failed: number }>> {
    const contract = options.contracts[publisher];
    const spec = contract?.events[event];
    if (!contract || !spec) {
      return err(
        makeError({
          class: "authorization",
          code: MODULE_ERROR_CODES.foreignEvent,
          userMessage: "This module cannot publish that event.",
          operatorDetail: `module ${publisher} published undeclared event ${event}`,
          retryable: false,
        }),
      );
    }
    const parsed = spec.payload.safeParse(payload);
    if (!parsed.success) {
      return err(
        makeError({
          class: "validation",
          code: MODULE_ERROR_CODES.invalidInput,
          userMessage: "The event payload is not valid.",
          operatorDetail: `module ${publisher} event ${event}: ${parsed.error.issues
            .slice(0, 3)
            .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
            .join("; ")}`,
          retryable: false,
        }),
      );
    }

    let delivered = 0;
    let failed = 0;
    for (const decl of options.topology.modules) {
      const edge = decl.consumes.find((candidate) => candidate.module === publisher);
      if (!edge || !edge.events.includes(event)) continue;
      const handler = providerOf(decl.id).handlers?.[`${publisher}.${event}`];
      if (!handler) continue;
      grantArtifacts(contextOf(decl.id), parsed.data);
      const started = clock.now().getTime();
      const seq = log.length + 1;
      const envelope = await binding(decl.id).envelopeFor(publisher, event, contract.version, null);
      let result: Result<void>;
      try {
        result = await eventSink.deliver(
          { fromModule: publisher, event, toModule: decl.id, payload: parsed.data, envelope },
          (copy) => handler(copy, contextOf(decl.id)),
        );
      } catch (error) {
        result = err(
          makeError({
            class: "internal",
            code: MODULE_ERROR_CODES.internal,
            userMessage: "Something went wrong.",
            operatorDetail: `module ${decl.id} handler for ${publisher}.${event} threw: ${
              error instanceof Error ? error.message : String(error)
            }`,
            retryable: false,
          }),
        );
      }
      const failedDelivery = result.status === "error";
      const code = result.status === "error" ? result.error.code : null;
      if (failedDelivery) failed += 1;
      else delivered += 1;
      log.push({
        seq,
        kind: "event",
        caller: decl.id,
        provider: publisher,
        operation: event,
        outcome: failedDelivery ? "error" : "ok",
        code,
        durationMs: clock.now().getTime() - started,
      });
    }
    return ok({ delivered, failed });
  }

  function start(): Result<{ modules: number }> {
    const problems: string[] = [];
    const verified = options.topology.modules.filter(
      (decl) => decl.kind === "foundation" || decl.kind === "domain" || decl.kind === "composition",
    );

    for (const decl of verified) {
      const contract = options.contracts[decl.id];
      if (!contract) {
        problems.push(`module ${decl.id} has no contract`);
      } else if (contract.module !== decl.id) {
        problems.push(`contract key ${decl.id} declares module ${contract.module}`);
      }
      const factory = options.providers[decl.id];
      if (!factory) {
        problems.push(`module ${decl.id} has no provider`);
        continue;
      }
      const provider = providerOf(decl.id);
      if (contract) {
        const declared = Object.keys(contract.operations).filter(
          (name) => name !== "describe" && name !== "health",
        );
        const implemented = Object.keys(provider.operations);
        for (const operation of declared) {
          if (!implemented.includes(operation)) {
            problems.push(`module ${decl.id} does not implement ${operation}`);
          }
        }
        for (const operation of implemented) {
          if (!declared.includes(operation)) {
            problems.push(`module ${decl.id} implements ${operation} which its contract does not declare`);
          }
        }
      }
      for (const key of Object.keys(provider.handlers ?? {})) {
        const dot = key.indexOf(".");
        const producer = dot === -1 ? key : key.slice(0, dot);
        const event = dot === -1 ? "" : key.slice(dot + 1);
        const edge = decl.consumes.find((candidate) => candidate.module === producer);
        if (!edge || !edge.events.includes(event)) {
          problems.push(`module ${decl.id} handles ${key} but declares no such edge event`);
        }
      }
    }

    for (const decl of options.topology.modules) {
      for (const edge of decl.consumes) {
        const providerContract = options.contracts[edge.module];
        if (!providerContract) continue;
        for (const operation of edge.operations) {
          if (!(operation in providerContract.operations)) {
            problems.push(`${decl.id} uses ${edge.module}.${operation} which the contract lacks`);
          }
        }
        for (const event of edge.events) {
          if (!(event in providerContract.events)) {
            problems.push(`${decl.id} uses ${edge.module}.${event} which the contract lacks`);
          }
        }
      }
    }

    if (problems.length > 0) {
      return err(
        makeError({
          class: "internal",
          code: MODULE_ERROR_CODES.startupFailed,
          userMessage: "The product cannot start.",
          operatorDetail: problems.sort().join("\n"),
          retryable: false,
        }),
      );
    }
    return ok({ modules: options.topology.modules.length });
  }

  return {
    start,
    contextOf,
    client: (callerModule, contract) => createModuleClient(contract, binding(callerModule)),
    callLog: () => log,
    edgesTraversed: () => {
      const pairs = new Map<string, [string, string]>();
      for (const entry of log) {
        if (entry.caller === "platform") continue;
        pairs.set(`${entry.caller}\u0000${entry.provider}`, [entry.caller, entry.provider]);
      }
      return [...pairs.values()].sort((left, right) =>
        left[0] === right[0] ? left[1].localeCompare(right[1]) : left[0].localeCompare(right[0]),
      );
    },
  };
}
