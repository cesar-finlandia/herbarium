import { z } from "zod";

export const MODULE_ID_REGEX = /^[a-z][a-z0-9-]{2,31}$/;

export type ModuleKind = "foundation" | "domain" | "composition" | "surface" | "verification";
export const MODULE_KINDS: readonly ModuleKind[] = [
  "foundation",
  "domain",
  "composition",
  "surface",
  "verification",
];

export type IndependenceReason = "owns-data" | "rate-of-change" | "isolates-cost" | "parallel-size";
export const INDEPENDENCE_REASONS: readonly IndependenceReason[] = [
  "owns-data",
  "rate-of-change",
  "isolates-cost",
  "parallel-size",
];

export type SizeBand = "XS" | "S" | "M" | "L";
export type EstimateKind = "operation" | "handler" | "entity" | "route" | "job";

export interface EstimateItem {
  kind: EstimateKind;
  name: string;
  size: SizeBand;
}

/** The consumer's declaration of what it uses from ONE provider module. */
export interface ModuleEdge {
  module: string;
  operations: string[];
  events: string[];
  needs: string[];
}

export interface ModuleDecl {
  id: string;
  kind: ModuleKind;
  purpose: string;
  rationale: string;
  reasons: IndependenceReason[];
  budgetLoc: number;
  extractable: boolean;
  consumes: ModuleEdge[];
  entities: string[];
  configKeys: string[];
  aiRoles: string[];
  eventsProduced: string[];
  libraries: string[];
  estimates: EstimateItem[];
  domain?: string | undefined;
}

export interface NeedDecl {
  id: string;
  consumer: string;
  statement: string;
  requirement: string;
}

export interface CapabilityBinding {
  capability: string;
  module: string;
  operations: string[];
  envelopeMicros: number;
  costAllocationMicros: Record<string, number>;
}

export interface RequirementMap {
  id: string;
  modules: string[];
  scenarios: string[];
}

export interface ScenarioDecl {
  id: string;
  summary: string;
  edges: [string, string][];
  capabilities: string[];
  failurePath: boolean;
}

export interface PlatformMapping {
  requirement: string;
  platform: string;
  delta: string;
}

export interface Topology {
  schema: 1;
  product: string;
  productBudgetLoc: number;
  modules: ModuleDecl[];
  needs: NeedDecl[];
  capabilities: CapabilityBinding[];
  requirements: RequirementMap[];
  scenarios: ScenarioDecl[];
  platformMapping: PlatformMapping[];
  justifications: Record<string, string>;
}

/** The hand-written part of a module card (everything derivable is derived, never stored). */
export interface ModuleCardHand {
  id: string;
  terms: { term: string; definition: string }[];
  abstractions: { name: string; uses: string[] }[];
  waivers: { rule: string; reason: string; by: string; expires: string }[];
}

const SIZE_BANDS = ["XS", "S", "M", "L"] as const;
const ESTIMATE_KINDS = ["operation", "handler", "entity", "route", "job"] as const;

const idString = z.string().regex(MODULE_ID_REGEX);

export const EstimateItemSchema = z
  .object({
    kind: z.enum(ESTIMATE_KINDS),
    name: z.string().regex(/^[a-z][a-z0-9_:.-]{1,63}$/),
    size: z.enum(SIZE_BANDS),
  })
  .strict();

export const ModuleEdgeSchema = z
  .object({
    module: idString,
    operations: z.array(z.string()),
    events: z.array(z.string()),
    needs: z.array(z.string()),
  })
  .strict();

export const ModuleDeclSchema = z
  .object({
    id: idString,
    kind: z.enum(["foundation", "domain", "composition", "surface", "verification"]),
    purpose: z
      .string()
      .refine((value) => {
        const words = value.trim().split(/\s+/).filter((word) => word.length > 0);
        return words.length >= 1 && words.length <= 100;
      }, "purpose must be 1 to 100 words"),
    rationale: z.string().min(10),
    reasons: z
      .array(z.enum(["owns-data", "rate-of-change", "isolates-cost", "parallel-size"]))
      .refine((values) => values.length !== 1, "reasons must be none or at least two")
      .refine((values) => new Set(values).size === values.length, "reasons must be distinct"),
    budgetLoc: z.number().int().min(0).max(100000),
    extractable: z.boolean(),
    consumes: z.array(ModuleEdgeSchema),
    entities: z.array(z.string()),
    configKeys: z.array(z.string()),
    aiRoles: z.array(z.string()),
    eventsProduced: z.array(z.string().regex(/^[a-z][a-z0-9_]{1,47}$/)),
    libraries: z.array(z.string()),
    estimates: z.array(EstimateItemSchema),
    domain: z.string().optional(),
  })
  .strict();

export const NeedDeclSchema = z
  .object({
    id: z.string().regex(/^N-[0-9]{2,4}$/),
    consumer: z.string(),
    statement: z.string(),
    requirement: z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{1,31}$/),
  })
  .strict();

export const CapabilityBindingSchema = z
  .object({
    capability: z.string(),
    module: z.string(),
    operations: z.array(z.string()),
    envelopeMicros: z.number().int(),
    costAllocationMicros: z.record(z.number()),
  })
  .strict();

export const RequirementMapSchema = z
  .object({
    id: z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{1,31}$/),
    modules: z.array(z.string()),
    scenarios: z.array(z.string()),
  })
  .strict();

export const ScenarioDeclSchema = z
  .object({
    id: z.string().regex(/^S-[0-9]{2,4}$/),
    summary: z.string(),
    edges: z.array(z.tuple([z.string(), z.string()])),
    capabilities: z.array(z.string()),
    failurePath: z.boolean(),
  })
  .strict();

export const PlatformMappingSchema = z
  .object({
    requirement: z.string(),
    platform: z.string(),
    delta: z.string(),
  })
  .strict();

export const TopologySchema: z.ZodType<Topology> = z
  .object({
    schema: z.literal(1),
    product: z.string().regex(/^[a-z0-9][a-z0-9_-]{2,63}$/),
    productBudgetLoc: z.number().int(),
    modules: z.array(ModuleDeclSchema),
    needs: z.array(NeedDeclSchema),
    capabilities: z.array(CapabilityBindingSchema),
    requirements: z.array(RequirementMapSchema),
    scenarios: z.array(ScenarioDeclSchema),
    platformMapping: z.array(PlatformMappingSchema),
    justifications: z.record(z.string()),
  })
  .strict();

export const ModuleCardHandSchema: z.ZodType<ModuleCardHand> = z
  .object({
    id: idString,
    terms: z
      .array(
        z
          .object({
            term: z.string(),
            definition: z.string(),
          })
          .strict(),
      )
      .max(12),
    abstractions: z.array(
      z
        .object({
          name: z.string(),
          uses: z.array(z.string()).min(2),
        })
        .strict(),
    ),
    waivers: z.array(
      z
        .object({
          rule: z.string(),
          reason: z.string(),
          by: z.string(),
          expires: z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/),
        })
        .strict(),
    ),
  })
  .strict();
