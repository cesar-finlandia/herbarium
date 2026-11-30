// DataLayer — tenant data platform per DP-DATA — PITR docs: packages/data/docs/pitr-drill.md (PRS-OPS-04) — restore via infra/docker/scripts/pitr-restore.sh
import type { Result, Clock, IdGenerator, TenantId, ProductId, ConsentResolver } from '@fp/kernel';
import { ok, err, makeError } from '@fp/kernel';
import { createConsentResolver } from './consent.js';
import type { DbPort, FilesPort, EntityDeclaration, ArtifactReference } from '@fp/contract';
import type { Identity } from '@fp/identity';
import postgres from 'postgres';
import { createPool } from './connection.js';
import { createPlatformStore } from './platform-store.js';
import type { PlatformStore } from './platform-store.js';
import { createDbPort } from './db-port.js';
import { createFilesPort, createS3Client } from './files.js';
import { registerEntities as registerEntitiesImpl, getEntityMap } from './entities.js';
import { migrate as migrateImpl } from './migrations.js';
import type { MigrationReport } from './migrations.js';
import { runSweep as runSweepImpl, lastSweepAt as lastSweepAtImpl } from './retention.js';
import type { RetentionSweepReport } from './retention.js';
import { exportTenant as exportTenantImpl } from './export.js';
import { deleteTenant as deleteTenantImpl } from './delete.js';
import type { DeletionReport, VendorTerminateHook } from './delete.js';
import { audit as auditImpl } from './audit.js';
import type { AuditEvent, AuditEventInput } from './audit.js';
import { getEncryptionKeyRef, getEncryptionKey } from './crypto.js';
import { registerInternals } from './internals.js';

export interface DataConfig {
  databaseUrl: string;
  objectStore: { endpoint: string; bucket: string; region: string };
  encryptionKeyRef: string;
  signedUrlMaxTtlSeconds: number;
  uploadMaxBytes: number;
  allowedUploadMimeTypes: string[];
  largeUpload?: import('./files-large.js').LargeUploadConfig;
}

export const ISOLATION_SUITE_PATH = 'packages/data/test/isolation/suite.test.ts';

export interface TenantScope {
  db: DbPort;
  files: FilesPort;
}

export interface DataLayer {
  forTenant(tenantId: TenantId, productId: ProductId): TenantScope;
  registerEntities(decls: EntityDeclaration[]): Result<void>;
  migrate(phase: 'expand' | 'contract'): Promise<Result<MigrationReport>>;
  exportTenant(tenantId: TenantId): Promise<Result<ArtifactReference>>;
  deleteTenant(
    tenantId: TenantId,
    opts: { graceDays: number; vendorTerminate?: VendorTerminateHook },
  ): Promise<Result<DeletionReport>>;
  /**
   * Default vendor-termination hook for tenant deletion (RUN-21, DP-DURABLE-DRIVER §6).
   * Set by composition when the deployment runs on a managed durable driver; absent means
   * the postgres driver, which holds no vendor state. An explicit per-call `vendorTerminate`
   * in `deleteTenant` opts wins over this default.
   */
  setVendorTerminateHook(hook: VendorTerminateHook | null): void;
  audit(e: AuditEventInput): Promise<Result<void>>;
  retention: { runSweep(): Promise<Result<RetentionSweepReport[]>>; lastSweepAt(): Promise<Result<string>> };
  consent: ConsentResolver;
  platform: PlatformStore;
}

export async function createDataLayer(
  cfg: DataConfig,
  deps: { clock: Clock; ids: IdGenerator; identity: Identity },
): Promise<Result<DataLayer>> {
  if (!cfg || typeof cfg.databaseUrl !== 'string' || cfg.databaseUrl.trim().length === 0) {
    return err(
      makeError({
        class: 'validation',
        code: 'data.invalid_config',
        userMessage: 'Invalid configuration.',
        operatorDetail: 'createDataLayer: databaseUrl non-empty required',
        retryable: false,
      }),
    );
  }
  if (
    !cfg.objectStore ||
    typeof cfg.objectStore.bucket !== 'string' ||
    cfg.objectStore.bucket.length < 3 ||
    cfg.objectStore.bucket.length > 63
  ) {
    return err(
      makeError({
        class: 'validation',
        code: 'data.invalid_config',
        userMessage: 'Invalid configuration.',
        operatorDetail: 'createDataLayer: objectStore.bucket 3..63 required',
        retryable: false,
      }),
    );
  }
  if (
    typeof cfg.signedUrlMaxTtlSeconds !== 'number' ||
    !Number.isInteger(cfg.signedUrlMaxTtlSeconds) ||
    cfg.signedUrlMaxTtlSeconds < 60 ||
    cfg.signedUrlMaxTtlSeconds > 604800
  ) {
    return err(
      makeError({
        class: 'validation',
        code: 'data.invalid_config',
        userMessage: 'Invalid configuration.',
        operatorDetail: 'createDataLayer: signedUrlMaxTtlSeconds 60..604800 required',
        retryable: false,
      }),
    );
  }
  if (
    typeof cfg.uploadMaxBytes !== 'number' ||
    !Number.isInteger(cfg.uploadMaxBytes) ||
    cfg.uploadMaxBytes < 1 ||
    cfg.uploadMaxBytes > 52428800
  ) {
    return err(
      makeError({
        class: 'validation',
        code: 'data.invalid_config',
        userMessage: 'Invalid configuration.',
        operatorDetail: 'createDataLayer: uploadMaxBytes 1..52428800 required',
        retryable: false,
      }),
    );
  }
  if (!Array.isArray(cfg.allowedUploadMimeTypes) || cfg.allowedUploadMimeTypes.length === 0) {
    return err(
      makeError({
        class: 'validation',
        code: 'data.invalid_config',
        userMessage: 'Invalid configuration.',
        operatorDetail: 'createDataLayer: allowedUploadMimeTypes non-empty required',
        retryable: false,
      }),
    );
  }
  // encryptionKeyRef validation via getEncryptionKeyRef / warning path
  try {
    getEncryptionKeyRef(cfg as unknown as DataConfig);
    const keyRes = getEncryptionKey();
    if (keyRes.status === 'error') {
      // warning path - do not block creation, but could log
      void keyRes;
    }
  } catch {}

  let pool: ReturnType<typeof postgres>;
  try {
    pool = createPool(cfg.databaseUrl);
  } catch (e) {
    return err(
      makeError({
        class: 'validation',
        code: 'data.invalid_config',
        userMessage: 'Invalid configuration.',
        operatorDetail: `createDataLayer: pool creation failed ${String((e as Error)?.message ?? e)}`,
        retryable: false,
        cause: e,
      }),
    );
  }

  const s3 = createS3Client({ endpoint: cfg.objectStore.endpoint, region: cfg.objectStore.region });

  const platform = createPlatformStore(pool as unknown as ReturnType<typeof postgres>);

  let vendorTerminateDefault: VendorTerminateHook | null = null;

  const dataLayer: DataLayer = {
    setVendorTerminateHook(hook: VendorTerminateHook | null): void {
      vendorTerminateDefault = hook;
    },
    forTenant(tenantId: TenantId, productId: ProductId): TenantScope {
      const db = createDbPort(
        pool as unknown as ReturnType<typeof postgres>,
        tenantId,
        productId,
        getEntityMap() as unknown as ReadonlyMap<string, EntityDeclaration>,
      );
      const files = createFilesPort(
        pool as unknown as ReturnType<typeof postgres>,
        s3,
        cfg as unknown as import('./files.js').DataConfig,
        deps.clock,
        deps.ids,
        tenantId,
        productId,
      );
      return { db, files };
    },
    registerEntities(decls: EntityDeclaration[]): Result<void> {
      return registerEntitiesImpl(decls);
    },
    async migrate(phase: 'expand' | 'contract'): Promise<Result<MigrationReport>> {
      return migrateImpl(pool as unknown as ReturnType<typeof postgres>, phase, deps.clock);
    },
    async exportTenant(tenantId: TenantId): Promise<Result<ArtifactReference>> {
      return exportTenantImpl(
        pool as unknown as ReturnType<typeof postgres>,
        s3,
        cfg as unknown as import('./files.js').DataConfig,
        deps.clock,
        deps.ids,
        tenantId,
        getEntityMap() as unknown as ReadonlyMap<string, EntityDeclaration>,
      );
    },
    async deleteTenant(
      tenantId: TenantId,
      opts: { graceDays: number; vendorTerminate?: VendorTerminateHook },
    ): Promise<Result<DeletionReport>> {
      return deleteTenantImpl(
        pool as unknown as ReturnType<typeof postgres>,
        s3,
        deps.clock,
        tenantId,
        {
          graceDays: opts.graceDays,
          ...(opts.vendorTerminate !== undefined
            ? { vendorTerminate: opts.vendorTerminate }
            : vendorTerminateDefault !== null
              ? { vendorTerminate: vendorTerminateDefault }
              : {}),
        },
        getEntityMap() as unknown as ReadonlyMap<string, EntityDeclaration>,
      );
    },
    async audit(e: AuditEventInput): Promise<Result<void>> {
      return auditImpl(pool as unknown as ReturnType<typeof postgres>, deps.clock, deps.ids, e);
    },
    retention: {
      async runSweep(): Promise<Result<RetentionSweepReport[]>> {
        return runSweepImpl(
          pool as unknown as ReturnType<typeof postgres>,
          s3,
          deps.clock,
          getEntityMap() as unknown as Map<string, EntityDeclaration>,
        );
      },
      async lastSweepAt(): Promise<Result<string>> {
        return lastSweepAtImpl(pool as unknown as ReturnType<typeof postgres>);
      },
    },
    consent: createConsentResolver(platform, deps.clock),
    platform,
  };

  registerInternals(dataLayer, {
    pool: pool as unknown as ReturnType<typeof postgres>,
    s3,
    bucket: cfg.objectStore.bucket,
    clock: deps.clock,
    ids: deps.ids,
  });
  return ok(dataLayer);
}

export type { PlatformStore } from './platform-store.js';
export { createPlatformStore } from './platform-store.js';
// DP-LL-PROFILE A1 + DP-LL-APP A2: the app's composition root and the verify-db harness
// build the single pool through the barrel (deep imports are banned by lint).
export { createPool, withTenant, ISOLATION_CHECK_QUERY } from './connection.js';
export type { AuditEvent, AuditEventInput } from './audit.js';
export type { MigrationReport } from './migrations.js';
export type { DeletionReport, VendorTerminateHook } from './delete.js';
export type { RetentionSweepReport } from './retention.js';

// Offline bootstrap: creates the local bucket without exposing the S3 SDK to callers.
export { ensureObjectStoreBucket } from './files.js';
export { sniffLargeType } from './files-large.js';

// DP-EXT-DATA HOST-11
export { withTenantTransaction } from './tenant-tx.js';
export type { TenantTx } from './tenant-tx.js';

// DP-EXT-DATA HOST-15
export { markOpaque, redactOpaque, unwrapOpaque, isOpaque, OPAQUE_PREFIX, OPAQUE_PLACEHOLDER } from './opaque.js';
export type { OpaqueText } from './opaque.js';

// DP-EXT-DATA HOST-18
export { createRateLimiter, createPgRateStore, formatRateRegister, PLATFORM_RATE_RULES } from './rate-limit.js';
export type { RateRule, RateStore } from './rate-limit.js';

// DP-EXT-DATA HOST-14, DATA-11
export { reserveUpload, commitUpload, storageUsedBytes, releaseUpload, UPLOAD_RESERVATION_TTL_SECONDS } from './uploads.js';
