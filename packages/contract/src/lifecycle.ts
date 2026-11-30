// @fp/contract lifecycle — ReadinessReport, ReleaseRecord, AdoptionMigrationReport (contracts #34, #35, #36 via D-BND-03)
import { z } from "zod";
import type { ClientId, ProductId } from "@fp/kernel";
import type { ModelPolicyRef } from "./manifest.js";
import { VERSION_REGEX } from "./manifest.js";
import { CAPABILITY_ID_REGEX } from "./capability.js";
import { ModelPolicyRefSchema } from "./manifest.js";

export interface ReadinessReport {
  productId: ProductId;
  standardVersion: string;
  criteria: { criterionId: string; verdict: "pass" | "fail" | "not_applicable"; evidenceRef: string }[];
  attestations: { criterionId: string; actor: string; date: string; expiresAt: string }[];
  level: "Incubating" | "Internal" | "Beta" | "Listed" | "Contracted";
  generatedAt: string;
}

export interface ReleaseRecord {
  releaseId: string;
  productId: ProductId;
  version: string;
  contractMajor: number;
  configSchemaVersion: number;
  modelPolicy: ModelPolicyRef;
  migrationsApplied: string[];
  evaluationResultRef: string;
  measuredCostMicros: number;
  clientUpgradeVerdicts: { clientId: ClientId; verdict: "safe" | "blocked"; detail: string }[];
  approvedBy: string;
  releasedAt: string;
}

export interface AdoptionMigrationReport {
  sourceEntryPath: string;
  mappedChassisSurfaces: { entrySymbol: string; platformEquivalent: string }[];
  unmapped: { entrySymbol: string; reason: string }[];
  derivedCapabilities: { id: string; sourceStage: string }[];
  findings: {
    kind: "direct_provider" | "filesystem_write" | "http_client" | "process_global" | "in_memory_state";
    file: string;
    line: number;
    detail: string;
  }[];
  readinessGaps: { criterionId: string; work: string; estimateHours: number }[];
}

export const ReadinessReportSchema = z.object({
  productId: z.string().min(1),
  standardVersion: z.string().min(1),
  criteria: z.array(
    z.object({
      criterionId: z.string().min(1),
      verdict: z.enum(["pass", "fail", "not_applicable"]),
      evidenceRef: z.string().min(1),
    }),
  ).min(1),
  attestations: z.array(
    z.object({
      criterionId: z.string().min(1),
      actor: z.string().min(1),
      date: z.string().datetime(),
      expiresAt: z.string().datetime(),
    }),
  ),
  level: z.enum(["Incubating", "Internal", "Beta", "Listed", "Contracted"]),
  generatedAt: z.string().datetime(),
});

export const ReleaseRecordSchema = z.object({
  releaseId: z.string().min(1),
  productId: z.string().min(1),
  version: z.string().regex(VERSION_REGEX),
  contractMajor: z.literal(1),
  configSchemaVersion: z.number().int().min(1),
  modelPolicy: ModelPolicyRefSchema,
  migrationsApplied: z.array(z.string().min(1)),
  evaluationResultRef: z.string().min(1),
  measuredCostMicros: z.number().int().min(0),
  clientUpgradeVerdicts: z.array(
    z.object({
      clientId: z.string().min(1),
      verdict: z.enum(["safe", "blocked"]),
      detail: z.string().min(1),
    }),
  ),
  approvedBy: z.string().min(1),
  releasedAt: z.string().datetime(),
});

export const AdoptionMigrationReportSchema = z.object({
  sourceEntryPath: z.string().min(1),
  mappedChassisSurfaces: z.array(
    z.object({
      entrySymbol: z.string().min(1),
      platformEquivalent: z.string().min(1),
    }),
  ),
  unmapped: z.array(
    z.object({
      entrySymbol: z.string().min(1),
      reason: z.string().min(1),
    }),
  ),
  derivedCapabilities: z.array(
    z.object({
      id: z.string().regex(CAPABILITY_ID_REGEX),
      sourceStage: z.string().min(1),
    }),
  ),
  findings: z.array(
    z.object({
      kind: z.enum(["direct_provider", "filesystem_write", "http_client", "process_global", "in_memory_state"]),
      file: z.string().min(1),
      line: z.number().int().min(1),
      detail: z.string().min(1),
    }),
  ),
  readinessGaps: z.array(
    z.object({
      criterionId: z.string().min(1),
      work: z.string().min(1),
      estimateHours: z.number().int().min(0),
    }),
  ),
});
