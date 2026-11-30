import { z } from "zod";
import type { ContractDocument } from "./module-contract.js";

export type ChangeClass = "patch" | "additive" | "breaking";
export type DeciderKind = "gate" | "architect-agent" | "founder";

export interface ContractLock {
  schema: 1;
  module: string;
  version: string;
  hash: string;
  rulesHash: string | null;
  lockedAt: string;
  approvedBy: string;
  document: ContractDocument;
}

export interface ContractChange {
  path: string;
  kind: "added" | "removed" | "changed";
  class: ChangeClass;
  detail: string;
}

export interface CcrImpact {
  consumers: { module: string; operations: string[]; events: string[] }[];
  stalePlans: string[];
  staleDoubles: string[];
  scenarios: string[];
  affectsBom: boolean;
}

export interface ChangeRequest {
  schema: 1;
  id: string;
  module: string;
  requester: string;
  rationale: string;
  failingUnit: string | null;
  fromVersion: string;
  fromHash: string;
  proposedHash: string | null;
  proposedDocument: ContractDocument | null;
  changeClass: ChangeClass | null;
  diff: ContractChange[];
  impact: CcrImpact | null;
  migrationPlan: string | null;
  status: "open" | "approved" | "rejected" | "applied";
  decision: { by: string; deciderKind: DeciderKind; at: string; note: string } | null;
  resultVersion: string | null;
  resultHash: string | null;
}

export interface LeanMetrics {
  srcLoc: number;
  bloatFindings: number;
  cloneRatio: number;
  testRatio: number;
  density: number | null;
}

export interface BomModule {
  id: string;
  version: string;
  contractHash: string;
  sourceHash: string;
  lean: LeanMetrics;
}

export interface Bom {
  schema: 1;
  id: string;
  product: string;
  modules: BomModule[];
  edgeCoverage: { covered: number; total: number };
  e2e: { scenarios: number; passed: number };
  verified: boolean;
  createdAt: string;
  bomHash: string;
}

export interface GateItem {
  id: string;
  ok: boolean;
  detail: string;
}

export interface GateResult {
  schema: 1;
  gate: string;
  module: string;
  ok: boolean;
  inputHash: string;
  items: GateItem[];
  unchecked: string[];
  evidenceFile: string | null;
}

export type WorkUnitState =
  | "planned"
  | "ready"
  | "running"
  | "healing"
  | "verifying"
  | "rework"
  | "suspended-availability"
  | "blocked-on-contract"
  | "blocked-other"
  | "done";

export const WORK_UNIT_STATES: readonly WorkUnitState[] = [
  "planned",
  "ready",
  "running",
  "healing",
  "verifying",
  "rework",
  "suspended-availability",
  "blocked-on-contract",
  "blocked-other",
  "done",
];

export interface LedgerTransition {
  at: string;
  from: WorkUnitState | null;
  to: WorkUnitState;
  cause: string;
}

export interface LedgerClaim {
  kind: "end-report" | "heal-diagnosis" | "declined-temptation";
  at: string;
  text: string;
}

export interface LedgerRecord {
  schema: 1;
  product: string;
  module: string;
  subPlan: string;
  workUnit: string;
  workOrderId: string;
  state: WorkUnitState;
  transitions: LedgerTransition[];
  model: { requested: string; resolved: string; provider: string } | null;
  prefix: { key: string; generation: number; charterHash: string } | null;
  budget: {
    locBudget: number;
    locNet: number;
    tokensIn: number;
    tokensOut: number;
    costMicros: number;
    elapsedMs: number;
  };
  attempts: number;
  healUsed: boolean;
  signatures: string[];
  gates: { gate: string; ok: boolean; evidenceFile: string | null }[];
  suspensions: { class: string; from: string; until: string | null }[];
  filesTouched: string[];
  contractHashes: Record<string, string>;
  merge: { result: "merged" | "rejected" | "pending"; commit: string | null };
  claims: LedgerClaim[];
}

const CHANGE_CLASS = ["patch", "additive", "breaking"] as const;
const DECIDER_KIND = ["gate", "architect-agent", "founder"] as const;
const WORK_UNIT_STATE = [
  "planned",
  "ready",
  "running",
  "healing",
  "verifying",
  "rework",
  "suspended-availability",
  "blocked-on-contract",
  "blocked-other",
  "done",
] as const;

const ContractDocumentRef = z.custom<ContractDocument>((value) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const document = value as Record<string, unknown>;
  return (
    document["schema"] === 1 &&
    typeof document["module"] === "string" &&
    typeof document["version"] === "string" &&
    typeof document["operations"] === "object" &&
    document["operations"] !== null &&
    typeof document["events"] === "object" &&
    document["events"] !== null
  );
});

const ContractChangeSchema = z
  .object({
    path: z.string(),
    kind: z.enum(["added", "removed", "changed"]),
    class: z.enum(CHANGE_CLASS),
    detail: z.string(),
  })
  .strict();

const CcrImpactSchema = z
  .object({
    consumers: z.array(
      z
        .object({
          module: z.string(),
          operations: z.array(z.string()),
          events: z.array(z.string()),
        })
        .strict(),
    ),
    stalePlans: z.array(z.string()),
    staleDoubles: z.array(z.string()),
    scenarios: z.array(z.string()),
    affectsBom: z.boolean(),
  })
  .strict();

export const ContractLockSchema: z.ZodType<ContractLock> = z
  .object({
    schema: z.literal(1),
    module: z.string(),
    version: z.string(),
    hash: z.string(),
    rulesHash: z.string().nullable(),
    lockedAt: z.string(),
    approvedBy: z.string(),
    document: ContractDocumentRef,
  })
  .strict();

export const ChangeRequestSchema: z.ZodType<ChangeRequest> = z
  .object({
    schema: z.literal(1),
    id: z.string(),
    module: z.string(),
    requester: z.string(),
    rationale: z.string(),
    failingUnit: z.string().nullable(),
    fromVersion: z.string(),
    fromHash: z.string(),
    proposedHash: z.string().nullable(),
    proposedDocument: ContractDocumentRef.nullable(),
    changeClass: z.enum(CHANGE_CLASS).nullable(),
    diff: z.array(ContractChangeSchema),
    impact: CcrImpactSchema.nullable(),
    migrationPlan: z.string().nullable(),
    status: z.enum(["open", "approved", "rejected", "applied"]),
    decision: z
      .object({
        by: z.string(),
        deciderKind: z.enum(DECIDER_KIND),
        at: z.string(),
        note: z.string(),
      })
      .strict()
      .nullable(),
    resultVersion: z.string().nullable(),
    resultHash: z.string().nullable(),
  })
  .strict()
  .refine((value) => !(value.status === "approved" || value.status === "applied") || value.decision !== null, {
    message: "an approved or applied change request needs a decision",
  });

const LeanMetricsSchema = z
  .object({
    srcLoc: z.number(),
    bloatFindings: z.number(),
    cloneRatio: z.number(),
    testRatio: z.number(),
    density: z.number().nullable(),
  })
  .strict();

const BomModuleSchema = z
  .object({
    id: z.string(),
    version: z.string(),
    contractHash: z.string(),
    sourceHash: z.string(),
    lean: LeanMetricsSchema,
  })
  .strict();

export const BomSchema: z.ZodType<Bom> = z
  .object({
    schema: z.literal(1),
    id: z.string(),
    product: z.string(),
    modules: z.array(BomModuleSchema),
    edgeCoverage: z.object({ covered: z.number(), total: z.number() }).strict(),
    e2e: z.object({ scenarios: z.number(), passed: z.number() }).strict(),
    verified: z.boolean(),
    createdAt: z.string(),
    bomHash: z.string(),
  })
  .strict();

const GateItemSchema = z
  .object({
    id: z.string(),
    ok: z.boolean(),
    detail: z.string(),
  })
  .strict();

export const GateResultSchema: z.ZodType<GateResult> = z
  .object({
    schema: z.literal(1),
    gate: z.string(),
    module: z.string(),
    ok: z.boolean(),
    inputHash: z.string(),
    items: z.array(GateItemSchema),
    unchecked: z.array(z.string()),
    evidenceFile: z.string().nullable(),
  })
  .strict();

export const LedgerRecordSchema: z.ZodType<LedgerRecord> = z
  .object({
    schema: z.literal(1),
    product: z.string(),
    module: z.string(),
    subPlan: z.string(),
    workUnit: z.string(),
    workOrderId: z.string(),
    state: z.enum(WORK_UNIT_STATE),
    transitions: z.array(
      z
        .object({
          at: z.string(),
          from: z.enum(WORK_UNIT_STATE).nullable(),
          to: z.enum(WORK_UNIT_STATE),
          cause: z.string(),
        })
        .strict(),
    ),
    model: z
      .object({ requested: z.string(), resolved: z.string(), provider: z.string() })
      .strict()
      .nullable(),
    prefix: z
      .object({ key: z.string(), generation: z.number(), charterHash: z.string() })
      .strict()
      .nullable(),
    budget: z
      .object({
        locBudget: z.number(),
        locNet: z.number(),
        tokensIn: z.number(),
        tokensOut: z.number(),
        costMicros: z.number(),
        elapsedMs: z.number(),
      })
      .strict(),
    attempts: z.number(),
    healUsed: z.boolean(),
    signatures: z.array(z.string()),
    gates: z.array(
      z
        .object({
          gate: z.string(),
          ok: z.boolean(),
          evidenceFile: z.string().nullable(),
        })
        .strict(),
    ),
    suspensions: z.array(
      z
        .object({
          class: z.string(),
          from: z.string(),
          until: z.string().nullable(),
        })
        .strict(),
    ),
    filesTouched: z.array(z.string()),
    contractHashes: z.record(z.string()),
    merge: z
      .object({
        result: z.enum(["merged", "rejected", "pending"]),
        commit: z.string().nullable(),
      })
      .strict(),
    claims: z.array(
      z
        .object({
          kind: z.enum(["end-report", "heal-diagnosis", "declined-temptation"]),
          at: z.string(),
          text: z.string(),
        })
        .strict(),
    ),
  })
  .strict();
