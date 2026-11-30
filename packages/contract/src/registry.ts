// @fp/contract registry
import { readdir, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import * as nodePath from "node:path";
import { pathToFileURL } from "node:url";
import { ok, err, makeError } from "@fp/kernel";
import type { Result } from "@fp/kernel";
import { SLUG_REGEX } from "./manifest.js";
import type { ProductManifest } from "./manifest.js";
import type { CapabilityDescriptor, CapabilityHandler } from "./capability.js";
import type { ProductDefinition } from "./define.js";
import { CONTRACT_MAJOR, validateProductDefinition } from "./define.js";

export interface ProductRegistry {
  list(): ProductManifest[];
  get(slug: string): Result<ProductDefinition<unknown>>;
  capability(slug: string, capabilityId: string): Result<CapabilityDescriptor<unknown, unknown>>;
  loadHandler(slug: string, capabilityId: string): Promise<Result<CapabilityHandler<unknown, unknown, unknown>>>;
  /** Register a platform-owned pseudo-product (X04 §3). Refused on `products/` slug collision. */
  registerPseudoProduct?(def: ProductDefinition<unknown>): Result<void>;
}

/**
 * The workspace root — the directory that holds `products/`.
 *
 * `loadRegistry` takes an explicit root, and every caller wants the same one: the
 * repository root. The processes that call it do not share a working directory
 * (`apps/api`, `apps/web`, `apps/worker`, the repository root for CLI tools), so
 * `process.cwd()` is not that answer. Locating the directory that holds
 * `pnpm-workspace.yaml` is, and it is the same rule the catalog build uses.
 */
export function workspaceRoot(): string {
  let dir = process.cwd();
  for (let depth = 0; depth < 12; depth += 1) {
    if (existsSync(nodePath.join(dir, "pnpm-workspace.yaml"))) return dir;
    const parent = nodePath.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return process.cwd();
}

/**
 * Should this process serve products that are not yet Listed?
 *
 * The serving registry hides `incubating` and `beta` products, which is right: `forge
 * release` is the gate and nothing should be sellable before it passes (`PRS-05`,
 * `CAT-02`). But a product this repository has just forged is `incubating` by definition,
 * so with no way to override it an operator could never *exercise* what they had built —
 * the only route to a working screen would be editing the manifest to claim a lifecycle the
 * product has not earned, which fabricates exactly the evidence the readiness gate exists
 * to demand.
 *
 * So it is one switch, read in one place, defaulting to the safe answer and refused
 * outright in production. Every serving composition — api, worker and web — asks this
 * function rather than deciding for itself, because three copies of the rule would be three
 * chances to drift, and a worker that disagrees with its API produces exactly the failure
 * this was found by: a run accepted and then dropped with "no handler registered".
 */
export function includeBelowListedFromEnv(env: Record<string, string | undefined> = process.env): boolean {
  return env.SERVE_BELOW_LISTED === "true" && env.NODE_ENV !== "production";
}

export async function loadRegistry(opts: { root: string; includeBelowListed: boolean }): Promise<Result<ProductRegistry>> {
  const productsRoot = `${opts.root}/products`;
  let entries: string[];
  try {
    entries = await readdir(productsRoot);
  } catch (e: unknown) {
    const code = (e as NodeJS.ErrnoException)?.code;
    if (code === "ENOENT") {
      const emptyMap = new Map<string, ProductDefinition<unknown>>();
      return ok(createRegistry(emptyMap));
    }
    return err(
      makeError({
        class: "internal",
        code: "contract.registry_load_failed",
        userMessage: "Failed to load registry.",
        operatorDetail: String((e as Error)?.message ?? String(e)),
        retryable: false,
      }),
    );
  }
  const map = new Map<string, ProductDefinition<unknown>>();
  const errors: string[] = [];
  const sorted = [...entries].sort();
  for (const slug of sorted) {
    if (!SLUG_REGEX.test(slug)) continue;
    const dirPath = `${productsRoot}/${slug}`;
    try {
      const s = await stat(dirPath);
      if (!s.isDirectory()) continue;
    } catch {
      continue;
    }
    const filePath = `${dirPath}/src/index.ts`;
    let mod: Record<string, unknown>;
    try {
      const href = pathToFileURL(filePath).href;
      mod = (await import(href)) as Record<string, unknown>;
    } catch (e: unknown) {
      errors.push(`contract.load_failed: slug=${slug} ${String((e as Error)?.message ?? String(e))}`);
      continue;
    }
    const defRaw = (mod as Record<string, unknown>)["default"];
    if (defRaw === undefined || defRaw === null || typeof defRaw !== "object") {
      errors.push(`contract.no_default_export: slug=${slug}`);
      continue;
    }
    // A product below `listed` is not this caller's concern, so it is skipped before it is
    // validated rather than after.
    //
    // `forge adopt` deliberately emits a skeleton full of `__FILL_REQUIRED_*` markers
    // (`FRG-01`: an unresolved decision is an explicit marker, never a silent default), and
    // that skeleton cannot validate — it is not meant to. Validating it anyway made the
    // freshly adopted product the reason `pnpm build` failed and `apps/api` refused to
    // boot, so the one command this repository exists to run broke the repository. A
    // product only has to load for the surfaces that serve it; the release gate
    // (`includeBelowListed: true`) still sees it, and still reports why it fails.
    if (!opts.includeBelowListed) {
      const rawLifecycle = (defRaw as { manifest?: { lifecycle?: unknown } }).manifest?.lifecycle;
      if (rawLifecycle === "incubating" || rawLifecycle === "beta") continue;
    }
    const validated = validateProductDefinition(defRaw);
    if (validated.status === "error") {
      errors.push(`contract.validation_failed: slug=${slug} ${validated.error.operatorDetail}`);
      continue;
    }
    const def = validated.value;
    if (def.manifest.contractMajor !== CONTRACT_MAJOR) {
      errors.push(`contract.major_mismatch: slug=${slug} expected ${CONTRACT_MAJOR} got ${def.manifest.contractMajor}`);
      continue;
    }
    const lc = def.manifest.lifecycle;
    if (!opts.includeBelowListed && (lc === "incubating" || lc === "beta")) {
      continue;
    }
    map.set(slug, def);
  }
  if (map.size === 0) {
    if (errors.length > 0) {
      return err(
        makeError({
          class: "validation",
          code: "contract.registry_empty",
          userMessage: "No products found.",
          operatorDetail: errors.join("\n"),
          retryable: false,
        }),
      );
    }
    return ok(createRegistry(map));
  }
  const sortedMap = new Map([...map.entries()].sort((a, b) => a[0].localeCompare(b[0])));
  return ok(createRegistry(sortedMap));
}

function createRegistry(map: Map<string, ProductDefinition<unknown>>): ProductRegistry {
  /**
   * A product is addressable by its slug and by its `productId`.
   *
   * The slug is what a URL and the storefront use; the `productId` is what every stored
   * row carries (`runs.product_id`, the price book). Callers
   * that start from a row therefore hold the id, not the slug, and every one of them was
   * either doing a linear scan over `list()` or — worse — passing the id where a slug was
   * expected and getting `contract.product_not_found`. One lookup table serves both.
   */
  const byId = new Map<string, ProductDefinition<unknown>>();
  for (const def of map.values()) byId.set(String(def.manifest.productId), def);
  const resolve = (slugOrId: string): ProductDefinition<unknown> | undefined =>
    map.get(slugOrId) ?? byId.get(slugOrId);

  return {
    registerPseudoProduct(def: ProductDefinition<unknown>): Result<void> {
      const validated = validateProductDefinition(def);
      if (validated.status === 'error') return validated as unknown as Result<void>;
      const slug = String(validated.value.manifest.slug);
      if (map.has(slug)) {
        return err(
          makeError({
            class: 'conflict',
            code: 'contract.pseudo_product_collision',
            userMessage: 'Pseudo-product slug collides with a product.',
            operatorDetail: `registerPseudoProduct: slug=${slug} collides`,
            retryable: false,
          }),
        );
      }
      map.set(slug, validated.value);
      byId.set(String(validated.value.manifest.productId), validated.value);
      return ok(undefined);
    },
    list(): ProductManifest[] {
      return [...map.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([, def]) => def.manifest);
    },
    get(slug: string): Result<ProductDefinition<unknown>> {
      const def = resolve(slug);
      if (def) return ok(def);
      return err(
        makeError({
          class: "not_found",
          code: "contract.product_not_found",
          userMessage: "Product not found.",
          operatorDetail: `ProductRegistry.get: slug=${slug} not found`,
          retryable: false,
        }),
      );
    },
    capability(slug: string, capabilityId: string): Result<CapabilityDescriptor<unknown, unknown>> {
      const defRes = ((): Result<ProductDefinition<unknown>> => {
        const def = resolve(slug);
        if (def) return ok(def);
        return err(
          makeError({
            class: "not_found",
            code: "contract.product_not_found",
            userMessage: "Product not found.",
            operatorDetail: `ProductRegistry.get: slug=${slug} not found`,
            retryable: false,
          }),
        );
      })();
      if (defRes.status === "error") return defRes as unknown as Result<CapabilityDescriptor<unknown, unknown>>;
      const def = defRes.value;
      const cap = def.capabilities.find((c) => c.id === capabilityId);
      if (!cap) {
        return err(
          makeError({
            class: "not_found",
            code: "contract.capability_not_found",
            userMessage: "Capability not found.",
            operatorDetail: `contract.capability_not_found: slug=${slug} cap=${capabilityId}`,
            retryable: false,
          }),
        );
      }
      return ok(cap);
    },
    async loadHandler(slug: string, capabilityId: string): Promise<Result<CapabilityHandler<unknown, unknown, unknown>>> {
      const capRes = (() => {
        const def = resolve(slug);
        if (!def)
          return err(
            makeError({
              class: "not_found",
              code: "contract.product_not_found",
              userMessage: "Product not found.",
              operatorDetail: `ProductRegistry.get: slug=${slug} not found`,
              retryable: false,
            }),
          );
        const cap = def.capabilities.find((c) => c.id === capabilityId);
        if (!cap)
          return err(
            makeError({
              class: "not_found",
              code: "contract.capability_not_found",
              userMessage: "Capability not found.",
              operatorDetail: `contract.capability_not_found: slug=${slug} cap=${capabilityId}`,
              retryable: false,
            }),
          );
        return ok(def);
      })();
      if (capRes.status === "error") return capRes as unknown as Result<CapabilityHandler<unknown, unknown, unknown>>;
      const def = capRes.value;
      const thunk = def.handlers[capabilityId];
      if (!thunk) {
        return err(
          makeError({
            class: "not_found",
            code: "contract.handler_not_found",
            userMessage: "Handler not found.",
            operatorDetail: `contract.handler_not_found: ${slug}/${capabilityId}`,
            retryable: false,
          }),
        );
      }
      try {
        const mod = await (thunk as () => Promise<{ default: CapabilityHandler<unknown, unknown, unknown> }>)();
        const handler = (mod as Record<string, unknown>)["default"];
        if (typeof handler !== "function") {
          return err(
            makeError({
              class: "validation",
              code: "contract.handler_not_function",
              userMessage: "Handler is not a function.",
              operatorDetail: `contract.handler_not_function: ${slug}/${capabilityId}`,
              retryable: false,
            }),
          );
        }
        return ok(handler as CapabilityHandler<unknown, unknown, unknown>);
      } catch (e: unknown) {
        return err(
          makeError({
            class: "internal",
            code: "contract.handler_load_failed",
            userMessage: "Handler failed to load.",
            operatorDetail: `contract.handler_load_failed: ${slug}/${capabilityId} cause=${String((e as Error)?.message ?? String(e))}`,
            retryable: true,
          }),
        );
      }
    },
  };
}
