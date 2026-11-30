// @fp/contract entities — EntityDeclaration, EntityColumn, RetentionClass, ArtifactReference (contracts #15, #16 via D-BND-03)
import { z } from "zod";
import type { ArtifactId, TenantId, ProductId, RunId, SensitiveClass } from "@fp/kernel";

const CAPABILITY_ID_REGEX = /^[a-z][a-z0-9_]{2,63}$/;
const COLUMN_NAME_REGEX = /^([a-z][a-z0-9_]{2,63}|id)$/;

/**
 * How long a row lives. `clinical_20y` is the clinical record kept 20 years from creation and retained, not deleted, when its owner asks for erasure.
 */
export type RetentionClass = "ephemeral_24h" | "short_30d" | "standard_1y" | "contractual_7y" | "clinical_20y" | "until_deletion";

export interface ArtifactReference {
  artifactId: ArtifactId;
  tenantId: TenantId;
  productId: ProductId;
  runId?: RunId;
  key: string;
  contentType: string;
  sizeBytes: number;
  checksumSha256: string;
  retentionClass: RetentionClass;
  maxSignedTtlSeconds: number;
}

export interface EntityColumn {
  name: string;
  // DP-LL-CONTRACT (LLK-07): "numeric" and "date" appended at the end so no existing
  // serialised order changes. numeric -> numeric, date -> date in the DDL emitter.
  type: "text" | "integer" | "bigint" | "boolean" | "timestamptz" | "jsonb" | "uuid" | "numeric" | "date";
  nullable: boolean;
  sensitiveClass?: SensitiveClass;
}

export interface EntityDeclaration {
  name: string;
  owningProductId: ProductId;
  columns: EntityColumn[];
  tenantColumn: "tenant_id";
  retentionClass: RetentionClass;
  inExport: boolean;
  inDeletion: boolean;
  migrationFiles: string[];
  ownerModule?: string;
}

export const EntityColumnSchema = z.object({
  name: z.string().regex(COLUMN_NAME_REGEX),
  type: z.enum(["text", "integer", "bigint", "boolean", "timestamptz", "jsonb", "uuid", "numeric", "date"]),
  nullable: z.boolean(),
  sensitiveClass: z.enum(["pii_name", "pii_email", "pii_phone", "pii_address", "secret", "financial", "health", "customer_content"]).optional(),
});

export const EntityDeclarationSchema = z.object({
  name: z.string().regex(CAPABILITY_ID_REGEX),
  owningProductId: z.string().min(1),
  columns: z.array(EntityColumnSchema).min(1),
  tenantColumn: z.literal("tenant_id"),
  retentionClass: z.enum(["ephemeral_24h", "short_30d", "standard_1y", "contractual_7y", "clinical_20y", "until_deletion"]),
  inExport: z.boolean(),
  inDeletion: z.boolean(),
  migrationFiles: z.array(z.string().min(1)),
  ownerModule: z.string().regex(/^[a-z][a-z0-9-]{2,31}$/).optional(),
});

export const ArtifactReferenceSchema = z.object({
  artifactId: z.string().min(1),
  tenantId: z.string().min(1),
  productId: z.string().min(1),
  runId: z.string().optional(),
  key: z.string().min(1),
  contentType: z.string().min(1),
  sizeBytes: z.number().int().min(0),
  checksumSha256: z.string().length(64).regex(/^[0-9a-fA-F]{64}$/),
  retentionClass: z.enum(["ephemeral_24h", "short_30d", "standard_1y", "contractual_7y", "clinical_20y", "until_deletion"]),
  maxSignedTtlSeconds: z.number().int().min(60).max(604800),
});
