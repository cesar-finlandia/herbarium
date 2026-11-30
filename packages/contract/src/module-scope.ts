import type { CorrelationSet, Result } from "@fp/kernel";
import { err, makeError } from "@fp/kernel";
import type { AiCallRequest, AiPort, DbPort, FilesPort, LogPort, ProductContext, SpanPort } from "./context.js";
import type { ModuleContract } from "./module-contract.js";
import type { ModuleClient } from "./module-client.js";

export class ModuleScopeError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "ModuleScopeError";
    this.code = code;
  }
}

export interface ModuleScopeDecl {
  module: string;
  entities: readonly string[];
  configKeys: readonly string[];
  aiRoles: readonly string[];
}

export interface ModuleContext
  extends Omit<ProductContext<unknown>, "config" | "db" | "files" | "ai" | "log" | "span" | "correlation"> {
  readonly module: string;
  readonly correlation: CorrelationSet;
  readonly config: Readonly<Record<string, unknown>>;
  readonly db: DbPort;
  readonly files: FilesPort;
  readonly ai: AiPort;
  readonly log: LogPort;
  readonly span: SpanPort;
  client<K extends ModuleContract>(contract: K): ModuleClient<K>;
  publish(event: string, payload: unknown): Promise<Result<{ delivered: number; failed: number }>>;
}

function denied(code: string, userMessage: string, operatorDetail: string): ReturnType<typeof err> {
  return err(makeError({ class: "authorization", code, userMessage, operatorDetail, retryable: false }));
}

function foreignArtifact(module: string, artifactId: string): ReturnType<typeof err> {
  return denied("module.foreign_artifact", "This module cannot access that artifact.", `module ${module} addressed artifact ${artifactId}`);
}

function badPath(value: string): boolean {
  if (value.startsWith("/") || value.includes("\\") || value.includes("\0")) return true;
  return value.split("/").includes("..");
}

function invalidPath(value: string, module: string): ReturnType<typeof err> {
  return err(
    makeError({
      class: "validation",
      code: "module.invalid_input",
      userMessage: "That file name is not allowed.",
      operatorDetail: `module ${module} addressed path ${value}`,
      retryable: false,
    }),
  );
}

export function createModuleContext(
  base: ProductContext<unknown>,
  decl: ModuleScopeDecl,
  bind: Pick<ModuleContext, "client" | "publish">,
): ModuleContext {
  const module = decl.module;
  const ownedConfig =
    typeof base.config === "object" && base.config !== null && !Array.isArray(base.config)
      ? Object.fromEntries(
          decl.configKeys
            .filter((key) => Object.prototype.hasOwnProperty.call(base.config as Record<string, unknown>, key))
            .map((key) => [key, (base.config as Record<string, unknown>)[key]]),
        )
      : {};
  const config = new Proxy(Object.freeze(ownedConfig), {
    get(target, property) {
      if (typeof property === "symbol" || property === "then" || property === "toJSON") return undefined;
      if (!Object.prototype.hasOwnProperty.call(target, property)) {
        // A key the module declared but the product did not set reads as unset.
        if (decl.configKeys.includes(property)) return undefined;
        throw new ModuleScopeError("module.foreign_config", `module ${module} read config key ${property}`);
      }
      return target[property];
    },
  });

  const db: DbPort = {
    insert: (entity, row) =>
      decl.entities.includes(entity)
        ? base.db.insert(entity, row)
        : Promise.resolve(
            denied("module.foreign_entity", "This module cannot access that data.", `module ${module} addressed entity ${entity}`),
          ),
    select: (entity, where, opts) =>
      decl.entities.includes(entity)
        ? base.db.select(entity, where, opts)
        : Promise.resolve(
            denied("module.foreign_entity", "This module cannot access that data.", `module ${module} addressed entity ${entity}`),
          ),
    update: (entity, where, patch) =>
      decl.entities.includes(entity)
        ? base.db.update(entity, where, patch)
        : Promise.resolve(
            denied("module.foreign_entity", "This module cannot access that data.", `module ${module} addressed entity ${entity}`),
          ),
    delete: (entity, where) =>
      decl.entities.includes(entity)
        ? base.db.delete(entity, where)
        : Promise.resolve(
            denied("module.foreign_entity", "This module cannot access that data.", `module ${module} addressed entity ${entity}`),
          ),
  };

  const readable = new Set<string>();
  async function refreshReadable(): Promise<void> {
    const listed = await base.files.list(`${module}/`);
    if (listed.status === "ok" || listed.status === "degraded") {
      for (const ref of listed.value) readable.add(ref.artifactId as string);
    }
  }
  const files: FilesPort = {
    put: async (key, body, meta) => {
      const bad = badPath(key) ? invalidPath(key, module) : null;
      if (bad) return bad;
      const result = await base.files.put(`${module}/${key}`, body, meta);
      if (result.status === "ok" || result.status === "degraded") readable.add(result.value.artifactId as string);
      return result;
    },
    list: async (prefix) => {
      const bad = badPath(prefix) ? invalidPath(prefix, module) : null;
      if (bad) return bad;
      return base.files.list(`${module}/${prefix}`);
    },
    get: async (artifactId) => {
      const bad = badPath(artifactId) ? invalidPath(artifactId, module) : null;
      if (bad) return bad;
      if (!readable.has(artifactId as string)) await refreshReadable();
      return readable.has(artifactId as string)
        ? base.files.get(artifactId)
        : denied(
            "module.foreign_artifact",
            "This module cannot access that artifact.",
            `module ${module} addressed artifact ${artifactId}`,
          );
    },
    getRange: async (artifactId, start, endInclusive) => {
      const bad = badPath(artifactId) ? invalidPath(artifactId, module) : null;
      if (bad) return bad;
      if (!readable.has(artifactId as string)) await refreshReadable();
      if (!readable.has(artifactId as string)) return foreignArtifact(module, artifactId as string);
      return base.files.getRange
        ? base.files.getRange(artifactId, start, endInclusive)
        : denied("module.unsupported", "This file service cannot do that.", `module ${module} asked for a range of ${artifactId}`);
    },
    remove: async (artifactId) => {
      const bad = badPath(artifactId) ? invalidPath(artifactId, module) : null;
      if (bad) return bad;
      if (!readable.has(artifactId as string)) await refreshReadable();
      if (!readable.has(artifactId as string)) return foreignArtifact(module, artifactId as string);
      if (!base.files.remove) return denied("module.unsupported", "This file service cannot do that.", `module ${module} removed ${artifactId}`);
      const removed = await base.files.remove(artifactId);
      if (removed.status === "ok") readable.delete(artifactId as string);
      return removed;
    },
    signedUrl: async (artifactId, ttlSeconds) => {
      const bad = badPath(artifactId) ? invalidPath(artifactId, module) : null;
      if (bad) return bad;
      if (!readable.has(artifactId as string)) await refreshReadable();
      return readable.has(artifactId as string)
        ? base.files.signedUrl(artifactId, ttlSeconds)
        : denied(
            "module.foreign_artifact",
            "This module cannot access that artifact.",
            `module ${module} addressed artifact ${artifactId}`,
          );
    },
  };

  const ai: AiPort = {
    call: (req: AiCallRequest) =>
      decl.aiRoles.includes(req.role)
        ? base.ai.call(req)
        : Promise.resolve(
            denied(
              "module.foreign_ai_role",
              "This module cannot use that AI role.",
              `module ${module} addressed AI role ${req.role}`,
            ),
          ),
    tool: (req) => base.ai.tool(req),
  };
  const roleGuard = (role: string): ReturnType<typeof denied> | null =>
    decl.aiRoles.includes(role)
      ? null
      : denied("module.foreign_ai_role", "This module cannot use that AI role.", `module ${module} addressed AI role ${role}`);
  const baseSpeech = base.ai.speech;
  if (typeof baseSpeech === "function") ai.speech = async (req) => roleGuard(req.role) ?? baseSpeech.call(base.ai, req);
  const baseImage = base.ai.image;
  if (typeof baseImage === "function") ai.image = async (req) => roleGuard(req.role) ?? baseImage.call(base.ai, req);
  const baseVideo = base.ai.video;
  if (baseVideo !== undefined) {
    ai.video = {
      capability: async (req) => roleGuard(req.role) ?? baseVideo.capability(req),
      start: async (req) => roleGuard(req.role) ?? baseVideo.start(req),
      poll: async (role, handle) => roleGuard(role) ?? baseVideo.poll(role, handle),
      fetch: async (role, handle, index) => roleGuard(role) ?? baseVideo.fetch(role, handle, index),
      cancel: async (role, handle) => roleGuard(role) ?? baseVideo.cancel(role, handle),
    };
  }

  const log: LogPort = {
    debug: (msg, fields) => base.log.debug(msg, { ...fields, module }),
    info: (msg, fields) => base.log.info(msg, { ...fields, module }),
    warn: (msg, fields) => base.log.warn(msg, { ...fields, module }),
    error: (msg, fields) => base.log.error(msg, { ...fields, module }),
  };

  const span: SpanPort = {
    start: (name, attrs) => base.span.start(name, { ...attrs, module }),
  };

  const context: ModuleContext = {
    ...base,
    module,
    correlation: { ...base.correlation, moduleId: module },
    config,
    db,
    files,
    ai,
    log,
    span,
    client: bind.client,
    publish: bind.publish,
  };
  readableArtifacts.set(context, readable);
  return context;
}

const readableArtifacts = new WeakMap<ModuleContext, Set<string>>();

export function grantArtifacts(context: ModuleContext, value: unknown): void {
  try {
    const readable = readableArtifacts.get(context);
    if (readable === undefined) return;
    const pending: Array<{ node: unknown; depth: number }> = [{ node: value, depth: 0 }];
    const seen = new Set<object>();
    let visited = 0;
    for (let head = 0; head < pending.length && visited < 2000; head += 1) {
      const current = pending[head];
      if (current === undefined) continue;
      visited += 1;
      const { node, depth } = current;
      if (Array.isArray(node)) {
        if (depth < 6) for (const item of node) pending.push({ node: item, depth: depth + 1 });
        continue;
      }
      if (typeof node !== "object" || node === null) continue;
      if (seen.has(node)) continue;
      seen.add(node);
      const proto: unknown = Object.getPrototypeOf(node);
      if (proto !== Object.prototype && proto !== null) continue;
      for (const key of Object.keys(node)) {
        const child = (node as Record<string, unknown>)[key];
        if (key === "artifactId" && typeof child === "string") readable.add(child);
        if (depth < 6) pending.push({ node: child, depth: depth + 1 });
      }
    }
  } catch {
    return;
  }
}
