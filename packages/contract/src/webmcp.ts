// @fp/contract webmcp — AgentToolDescriptor and the capability → tool projection (contract #26, `CON-16`).
//
// The governing idea (`PGOV-AGENT-01`): **an agent tool is never authored.** It is a projection
// of a declaration the product already made. A product declares capabilities because `CON-03`
// requires it; that declaration carries an id, a label, an input schema, an idempotency rule, a
// cost envelope and a required entitlement — which is, exactly, everything a tool descriptor
// needs. So every product in this repository — including one `forge new` emitted five minutes
// ago and one `forge adopt` lifted out of a hackathon entry — is agent-native the moment it
// loads, with no `webmcp` block in its manifest and no generator template to keep in sync.
//
// `AgentToolDescriptor` is deliberately **transport-neutral**. It is the shape the in-page chat
// reads, the shape fed to the browser's model-context registration function, and the shape the
// API returns.
// One registry, many consumers (`PGOV-AGENT-02`): if the browser agent and the in-page chat ever
// saw different tool sets, one of them would be lying about what the page can do.

import { z } from "zod";
import type { CapabilityDescriptor } from "./capability.js";
import { capabilityKindOf } from "./capability.js";
import type { ProductDefinition } from "./define.js";
import { zodToJsonSchema } from "./jsonschema.js";
import type { JsonSchema } from "./jsonschema.js";

/**
 * Tool names are `snake_case`, because that is what every agent runtime in the wild expects and
 * what the WebMCP examples use. Capability ids are `camelCase` (`CAPABILITY_ID_REGEX`), so the
 * projection converts; `agentToolName` is the single place that conversion happens.
 */
export const AGENT_TOOL_NAME_REGEX = /^[a-z][a-z0-9_]{2,79}$/;

/** Where a registered tool came from. An operator reading an audit row needs this. */
export type AgentToolSource = "capability" | "ui_module" | "platform";

/**
 * MCP's standard tool annotations, plus the two the platform must add.
 *
 * `readOnlyHint` is not decoration here — it is the **enforcement input** for the confirmation
 * gate (`PGOV-AGENT-03`). A tool that is not read-only cannot be executed by an agent without an
 * explicit human action in the page. That is the same rule `CUS-N3` and `PGOV-TRUST-04` already
 * impose on quotes and provisioning, applied to the agent surface.
 */
export interface AgentToolAnnotations {
  readOnlyHint: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint: boolean;
}

/** Contract #26 — the canonical, transport-neutral agent tool descriptor. */
export interface AgentToolDescriptor {
  /** Globally unique within a page. `snake_case`, `AGENT_TOOL_NAME_REGEX`. */
  name: string;
  /** Short human-readable label, shown in the chat's tool list and in audit rows. */
  title: string;
  /** What the tool does, in the words a model needs to choose it correctly. */
  description: string;
  /** JSON Schema for the arguments, projected from the declaring Zod schema. */
  inputSchema: JsonSchema;
  annotations: AgentToolAnnotations;
  source: AgentToolSource;
  /**
   * `never` for read-only tools; `always` for everything else. The registry enforces this — a
   * caller cannot opt out, because the caller is the thing being guarded against.
   */
  confirm: "never" | "always";
  /** Present for `source: 'capability'`. Lets the surface deny before it dispatches (`BIL-04`). */
  requiredEntitlement?: string;
  /** Present for `source: 'capability'`. The product whose capability this is. */
  productSlug?: string;
  /**
   * Present for `source: 'capability'`. The product's platform id (`ProductId`), as
   * distinct from its slug. The slug names the tool and reads well in prose; the id is
   * what the platform acts on — billing keys subscriptions by it, runs are recorded
   * under it (`KER-01`). A descriptor without it can be discovered but never executed:
   * the run-creation call would address a product no subscription names.
   */
  productId?: string;
  /** Present for `source: 'capability'`. The capability id, unprojected. */
  capabilityId?: string;
  /**
   * Present for `source: 'capability'`. Executing this tool does not do the work — it creates a
   * durable Run and returns its id (`PGOV-AGENT-04`). The browser is allowed to disappear.
   */
  producesRun?: boolean;
  /** Micros ceiling for one invocation, carried so a surface can warn before it spends. */
  maxCostMicros?: number;
}

export const AgentToolAnnotationsSchema = z.object({
  readOnlyHint: z.boolean(),
  destructiveHint: z.boolean().optional(),
  idempotentHint: z.boolean().optional(),
  openWorldHint: z.boolean(),
});

export const AgentToolDescriptorSchema = z.object({
  name: z.string().regex(AGENT_TOOL_NAME_REGEX),
  title: z.string().min(1).max(100),
  description: z.string().min(1).max(1000),
  inputSchema: z.record(z.unknown()),
  annotations: AgentToolAnnotationsSchema,
  source: z.enum(["capability", "ui_module", "platform"]),
  confirm: z.enum(["never", "always"]),
  requiredEntitlement: z.string().min(1).optional(),
  productSlug: z.string().min(1).optional(),
  productId: z.string().min(1).optional(),
  capabilityId: z.string().min(1).optional(),
  producesRun: z.boolean().optional(),
  maxCostMicros: z.number().int().min(0).optional(),
});

/** `camelCase` capability id + product slug → the `snake_case` tool name agents expect. */
export function agentToolName(productSlug: string, capabilityId: string): string {
  const snake = (s: string): string =>
    s
      .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
      .replace(/[^a-zA-Z0-9]+/g, "_")
      .replace(/_+/g, "_")
      .replace(/^_|_$/g, "")
      .toLowerCase();
  return `${snake(productSlug)}_${snake(capabilityId)}`.slice(0, 80);
}

/**
 * Is this capability safe for an agent to invoke without asking a human first?
 *
 * The platform has no `readOnly` field on `CapabilityDescriptor` and deliberately does not add
 * one: a new boolean is a new thing every product author can get wrong, and the safe default of
 * a *missing* boolean is the unsafe one. Instead the answer is derived, and it is derived
 * pessimistically — a capability is treated as read-only only when its own declaration already
 * says so in three independent ways:
 *
 *   - it spends nothing (`costEnvelope.maxCostMicros === 0`), so it cannot run up a bill;
 *   - it is `light` class, so it is not a long job someone should watch; and
 *   - it is visitor-eligible, which is the product's own statement that a stranger may run it.
 *
 * Everything else — which in practice is every capability that costs money — is `confirm:
 * 'always'`. A product that wants a genuinely free lookup exposed to agents can say so by
 * declaring it that way, which is a statement in the manifest an operator can review.
 */
export function capabilityIsReadOnly(cap: CapabilityDescriptor<unknown, unknown>): boolean {
  return cap.costEnvelope.maxCostMicros === 0 && cap.concurrencyClass === "light" && cap.visitorEligible;
}

/**
 * Project one capability to one agent tool.
 *
 * The description is assembled rather than copied because a model choosing between eleven tools
 * needs to know what the tool *costs* and what it *does to the world*, not only its label.
 *
 * `productId` is optional only so older callers keep compiling; every production caller
 * passes the manifest's product id (`productAgentTools`, the API's agent routes). A tool
 * projected without it spikes at execution time, not at discovery — see `productId`.
 */
export function capabilityToAgentTool(
  productSlug: string,
  productName: string,
  cap: CapabilityDescriptor<unknown, unknown>,
  productId?: string,
): AgentToolDescriptor {
  const readOnly = capabilityIsReadOnly(cap);
  const parts = [
    `${cap.label} — a ${productName} capability.`,
    readOnly
      ? "Read-only: returns a result directly."
      : "Starts a durable run and returns its runId; the result arrives on the run's event stream.",
    `Typically completes in ~${Math.round(cap.durationBand.p50Ms / 1000)}s (ceiling ${Math.round(cap.durationBand.maxMs / 1000)}s).`,
  ];
  if (cap.costEnvelope.maxCostMicros > 0) {
    parts.push(`Costs up to ${cap.costEnvelope.maxCostMicros} micros per invocation and requires the '${cap.requiredEntitlement}' entitlement.`);
  }
  return {
    name: agentToolName(productSlug, cap.id),
    title: cap.label,
    description: parts.join(" ").slice(0, 1000),
    inputSchema: zodToJsonSchema(cap.input as unknown),
    annotations: {
      readOnlyHint: readOnly,
      destructiveHint: false,
      // `RUN-02` makes every capability idempotent inside its window by construction: the
      // declared `idempotencyKey(input)` is what collapses a repeated submission to one run.
      idempotentHint: true,
      openWorldHint: cap.costEnvelope.maxCostMicros > 0,
    },
    source: "capability",
    confirm: readOnly ? "never" : "always",
    requiredEntitlement: cap.requiredEntitlement,
    productSlug,
    ...(productId === undefined ? {} : { productId }),
    capabilityId: cap.id,
    // DP-LL-CONTRACT A4 (LLK-06): only kind "run" capabilities produce runs. A
    // deterministic write still confirms (confirm derives from readOnly, untouched above).
    producesRun: capabilityKindOf(cap) === "run" && !readOnly,
    maxCostMicros: cap.costEnvelope.maxCostMicros,
  };
}

/**
 * Every agent tool a product offers, derived from its definition alone.
 *
 * `apiExposed: false` capabilities are included: `apiExposed` governs the *public HTTP surface*
 * (`CON-12`), and an in-page agent is not the public HTTP surface — it is the signed-in human's
 * own session, doing what that human could do by clicking. Entitlement and the authorisation
 * decision function still govern the call (`IDN-05`), so this widens no authority.
 */
export function productAgentTools(def: ProductDefinition<unknown>): AgentToolDescriptor[] {
  const productId = (def.manifest as { productId?: string }).productId;
  return def.capabilities.map((cap) => capabilityToAgentTool(def.manifest.slug, def.manifest.displayName, cap, productId));
}
