// @fp/data files — tenant-isolated object storage via S3 per DP-DATA Alg-05
import type { FilesPort, ArtifactReference, RetentionClass } from '@fp/contract';
import type { TenantId, ProductId, ArtifactId, Clock, IdGenerator } from '@fp/kernel';
import { ok, err, makeError } from '@fp/kernel';
import type { Result } from '@fp/kernel';
import postgres from 'postgres';
import { createHash } from 'node:crypto';
import { S3Client, PutObjectCommand, GetObjectCommand, ListObjectsV2Command, HeadBucketCommand, CreateBucketCommand } from '@aws-sdk/client-s3';
import { getSignedUrl as presignGetSignedUrl } from '@aws-sdk/s3-presigner';
import { withTenant } from './connection.js';
import { createLargeFiles } from './files-large.js';
import type { LargeUploadConfig } from './files-large.js';

export interface DataConfig {
  databaseUrl: string;
  objectStore: { endpoint: string; bucket: string; region: string };
  encryptionKeyRef: string;
  signedUrlMaxTtlSeconds: number;
  uploadMaxBytes: number;
  allowedUploadMimeTypes: string[];
  largeUpload?: LargeUploadConfig;
}

const RETENTION_CLASSES: RetentionClass[] = ['ephemeral_24h', 'short_30d', 'standard_1y', 'contractual_7y', 'clinical_20y', 'until_deletion'];

export function createS3Client(objectStore: { endpoint: string; region: string; accessKey?: string; secretKey?: string }): S3Client {
  // Offline runs against MinIO, which requires static credentials; a deployed environment
  // leaves them unset and the SDK's default provider chain resolves the role (DAT-09).
  const accessKey = objectStore.accessKey ?? process.env.OBJECT_STORE_ACCESS_KEY;
  const secretKey = objectStore.secretKey ?? process.env.OBJECT_STORE_SECRET_KEY;
  const credentials =
    accessKey !== undefined && accessKey.length > 0 && secretKey !== undefined && secretKey.length > 0
      ? { credentials: { accessKeyId: accessKey, secretAccessKey: secretKey } }
      : {};
  return new S3Client({
    endpoint: objectStore.endpoint,
    region: objectStore.region,
    forcePathStyle: true,
    ...credentials,
  } as any);
}

/**
 * Creates the configured bucket if it does not already exist (NFR-OFFLINE-01).
 *
 * `@aws-sdk/client-s3` may only be constructed inside this package (Blueprint §0.2), so the
 * offline bootstrap reaches the object store through here rather than importing the SDK.
 */
export async function ensureObjectStoreBucket(objectStore: {
  endpoint: string;
  region: string;
  bucket: string;
  accessKey?: string;
  secretKey?: string;
}): Promise<Result<{ created: boolean }>> {
  const s3 = createS3Client(objectStore);
  try {
    await s3.send(new HeadBucketCommand({ Bucket: objectStore.bucket }));
    return ok({ created: false });
  } catch {
    try {
      await s3.send(new CreateBucketCommand({ Bucket: objectStore.bucket }));
      return ok({ created: true });
    } catch (e) {
      return err(
        makeError({
          class: 'upstream_unavailable',
          code: 'data.bucket_create_failed',
          userMessage: 'Object storage is unavailable.',
          operatorDetail: `CreateBucket ${objectStore.bucket} at ${objectStore.endpoint} failed: ${String((e as { message?: string })?.message ?? e)}`,
          retryable: true,
          cause: e,
        }),
      );
    }
  } finally {
    s3.destroy();
  }
}

export function createFilesPort(
  pool: ReturnType<typeof postgres>,
  s3: S3Client,
  cfg: DataConfig,
  clock: Clock,
  ids: IdGenerator,
  tenantId: TenantId,
  productId: ProductId,
): FilesPort {
  const tenantIdStr = tenantId as unknown as string;
  const productIdStr = productId as unknown as string;
  const bucket = cfg.objectStore.bucket;

  /**
   * The run an artifact belongs to, when the key says so.
   *
   * `RUN` writes every run artifact under `runs/<runId>/…` (DP-RUN §6.10 A10), and the
   * `artifacts.run_id` column exists so retention, export and the operator console can find
   * a run's outputs. Nothing was ever filling it in, so every artifact the platform wrote
   * was unattributable — the column was there and always null. `FilesPort` has no run in
   * its scope, so the key is where the answer is.
   */
  function runIdFromKey(key: string): string | null {
    const match = /^runs\/([A-Za-z0-9_-]{3,64})\//.exec(key);
    return match === null ? null : (match[1] as string);
  }

  function makeNsKey(key: string): string {
    return 't/' + tenantIdStr + '/p/' + productIdStr + '/' + key;
  }
  function makeNsPrefix(prefix: string): string {
    return 't/' + tenantIdStr + '/p/' + productIdStr + '/' + prefix;
  }

  function sha256Hex(body: Uint8Array): string {
    return createHash('sha256').update(body).digest('hex');
  }

  function validateMagic(contentType: string, body: Uint8Array): boolean {
    if (contentType === 'text/plain') return true;
    if (contentType === 'application/pdf') {
      if (body.length < 4) return false;
      return body[0] === 0x25 && body[1] === 0x50 && body[2] === 0x44 && body[3] === 0x46;
    }
    if (contentType === 'image/png') {
      if (body.length < 8) return false;
      return (
        body[0] === 0x89 &&
        body[1] === 0x50 &&
        body[2] === 0x4e &&
        body[3] === 0x47 &&
        body[4] === 0x0d &&
        body[5] === 0x0a &&
        body[6] === 0x1a &&
        body[7] === 0x0a
      );
    }
    if (contentType === 'image/jpeg') {
      if (body.length < 2) return false;
      return body[0] === 0xff && body[1] === 0xd8;
    }
    return true;
  }

  async function put(
    key: string,
    body: Uint8Array,
    meta: { contentType: string; retentionClass: RetentionClass },
  ): Promise<Result<ArtifactReference>> {
    if (typeof key !== 'string' || key.length < 1 || key.length > 512 || key.includes('..') || key.includes('//')) {
      return err(
        makeError({
          class: 'validation',
          code: 'data.invalid_key',
          userMessage: 'Invalid key.',
          operatorDetail: `FilesPort put: invalid key length ${key?.length} or contains .. or //`,
          retryable: false,
        }),
      );
    }
    const nsKey = makeNsKey(key);
    if (!cfg.allowedUploadMimeTypes.includes(meta.contentType)) {
      return err(
        makeError({
          class: 'validation',
          code: 'data.mime_not_allowed',
          userMessage: 'Upload type not allowed.',
          operatorDetail: `FilesPort put: mime not allowed ${meta.contentType}`,
          retryable: false,
        }),
      );
    }
    if (body.length > cfg.uploadMaxBytes) {
      return err(
        makeError({
          class: 'validation',
          code: 'data.upload_too_large',
          userMessage: 'File exceeds maximum size.',
          operatorDetail: `FilesPort put: size ${body.length} exceeds ${cfg.uploadMaxBytes}`,
          retryable: false,
        }),
      );
    }
    if (!RETENTION_CLASSES.includes(meta.retentionClass as RetentionClass)) {
      return err(
        makeError({
          class: 'validation',
          code: 'data.invalid_retention_class',
          userMessage: 'Invalid retention class.',
          operatorDetail: `FilesPort put: invalid retentionClass ${meta.retentionClass}`,
          retryable: false,
        }),
      );
    }
    const checksumSha256 = sha256Hex(body);
    if (!validateMagic(meta.contentType, body)) {
      return err(
        makeError({
          class: 'validation',
          code: 'data.type_validation_failed',
          userMessage: 'File content does not match declared type.',
          operatorDetail: `FilesPort put: magic byte mismatch for ${meta.contentType}`,
          retryable: false,
        }),
      );
    }
    const artifactId = ids.next('art');
    // The S3 API takes the checksum base64-encoded; the hex digest is what the
    // `artifacts` row stores and what `get` verifies (`RUN-12`, F-04-01). Sending
    // the hex string made MinIO refuse every write with `Invalid checksum
    // provided`, so no run artifact — step checkpoint or output — ever persisted,
    // and a resumed run could not read its completed steps back (`RUN-03`).
    const checksumSha256Base64 = Buffer.from(checksumSha256, 'hex').toString('base64');
    try {
      await s3.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: nsKey,
          Body: body,
          ContentType: meta.contentType,
          ChecksumSHA256: checksumSha256Base64,
        }),
      );
    } catch (e) {
      return err(
        makeError({
          class: 'upstream_unavailable',
          code: 'data.object_store_unavailable',
          userMessage: 'File service temporarily unavailable.',
          operatorDetail: `FilesPort put S3 failed: ${String((e as { message?: string })?.message ?? e)}`,
          retryable: true,
          cause: e,
        }),
      );
    }
    const createdAt = clock.now().toISOString();
    const insertRes = await withTenant(pool, tenantIdStr, async (sql) => {
      try {
        const unsafe = (sql as unknown as { unsafe: (q: string, p: unknown[]) => Promise<unknown> }).unsafe;
        await unsafe(
          'INSERT INTO artifacts(artifact_id, tenant_id, product_id, run_id, key, content_type, size_bytes, checksum_sha256, retention_class, max_signed_ttl_seconds, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
          [artifactId, tenantIdStr, productIdStr, runIdFromKey(key), nsKey, meta.contentType, body.length, checksumSha256, meta.retentionClass, cfg.signedUrlMaxTtlSeconds, createdAt],
        );
        return ok(undefined);
      } catch (e) {
        const code = (e as { code?: string })?.code;
        if (code === '23505') {
          return err(
            makeError({
              class: 'conflict',
              code: 'data.conflict',
              userMessage: 'Record already exists.',
              operatorDetail: `postgres 23505: ${String((e as { message?: string })?.message ?? e)}`,
              retryable: false,
              cause: e,
            }),
          );
        }
        return err(
          makeError({
            class: 'internal',
            code: 'data.query_failed',
            userMessage: 'Internal error.',
            operatorDetail: `postgres insert artifact failed: ${String((e as { message?: string })?.message ?? e)}`,
            retryable: false,
            cause: e,
          }),
        );
      }
    });
    if (insertRes.status === 'error') return insertRes as unknown as Result<ArtifactReference>;
    const ref: ArtifactReference = {
      artifactId: artifactId as unknown as ArtifactId,
      tenantId: tenantId as unknown as TenantId,
      productId: productId as unknown as ProductId,
      key: nsKey,
      contentType: meta.contentType,
      sizeBytes: body.length,
      checksumSha256,
      retentionClass: meta.retentionClass,
      maxSignedTtlSeconds: cfg.signedUrlMaxTtlSeconds,
    };
    return ok(ref);
  }

  async function get(artifactId: ArtifactId): Promise<Result<Uint8Array>> {
    const artifactIdStr = artifactId as unknown as string;
    const rowRes = await withTenant(pool, tenantIdStr, async (sql) => {
      try {
        const unsafe = (sql as unknown as { unsafe: (q: string, p: unknown[]) => Promise<Record<string, unknown>[]> }).unsafe;
        const rows = await unsafe('SELECT * FROM artifacts WHERE artifact_id=$1', [artifactIdStr]);
        return ok(rows);
      } catch (e) {
        return err(
          makeError({
            class: 'internal',
            code: 'data.query_failed',
            userMessage: 'Internal error.',
            operatorDetail: `postgres get artifact failed: ${String((e as { message?: string })?.message ?? e)}`,
            retryable: false,
            cause: e,
          }),
        );
      }
    });
    if (rowRes.status === 'error') return rowRes as unknown as Result<Uint8Array>;
    const rows = (rowRes as { status: 'ok'; value: Record<string, unknown>[] }).value;
    if (rows.length === 0) {
      return err(
        makeError({
          class: 'not_found',
          code: 'data.artifact_not_found',
          userMessage: 'File not found.',
          operatorDetail: `FilesPort get: artifact ${artifactIdStr} not found`,
          retryable: false,
        }),
      );
    }
    const row = rows[0] as Record<string, unknown>;
    if ((row['tenant_id'] as string) !== tenantIdStr) {
      return err(
        makeError({
          class: 'not_found',
          code: 'data.artifact_not_found',
          userMessage: 'File not found.',
          operatorDetail: `FilesPort get: artifact ${artifactIdStr} not found (tenant mask)`,
          retryable: false,
        }),
      );
    }
    const s3Key = row['key'] as string;
    const storedChecksum = row['checksum_sha256'] as string;
    let s3Res: { Body?: { transformToByteArray?: () => Promise<Uint8Array>; } & Uint8Array };
    try {
      s3Res = (await s3.send(new GetObjectCommand({ Bucket: bucket, Key: s3Key }))) as unknown as typeof s3Res;
    } catch (e) {
      return err(
        makeError({
          class: 'upstream_unavailable',
          code: 'data.object_store_unavailable',
          userMessage: 'File service temporarily unavailable.',
          operatorDetail: `FilesPort get S3 failed: ${String((e as { message?: string })?.message ?? e)}`,
          retryable: true,
          cause: e,
        }),
      );
    }
    let bytes: Uint8Array;
    const bodyAny = s3Res.Body as unknown;
    if (bodyAny && typeof (bodyAny as { transformToByteArray?: unknown }).transformToByteArray === 'function') {
      bytes = await (bodyAny as { transformToByteArray: () => Promise<Uint8Array> }).transformToByteArray();
    } else if (bodyAny instanceof Uint8Array) {
      bytes = bodyAny;
    } else if (bodyAny && typeof bodyAny === 'object' && 'byteLength' in (bodyAny as Record<string, unknown>)) {
      bytes = bodyAny as Uint8Array;
    } else {
      bytes = new Uint8Array(0);
    }
    const computed = sha256Hex(bytes);
    if (computed !== storedChecksum) {
      return err(
        makeError({
          class: 'internal',
          code: 'data.checksum_mismatch',
          userMessage: 'File corrupted.',
          operatorDetail: `FilesPort get checksum mismatch for ${artifactIdStr}`,
          retryable: false,
        }),
      );
    }
    return ok(bytes);
  }

  async function signedUrl(artifactId: ArtifactId, ttlSeconds: number): Promise<Result<string>> {
    if (!Number.isInteger(ttlSeconds) || ttlSeconds < 1 || ttlSeconds > cfg.signedUrlMaxTtlSeconds) {
      return err(
        makeError({
          class: 'validation',
          code: 'data.ttl_out_of_range',
          userMessage: 'Requested link lifetime too long.',
          operatorDetail: `FilesPort signedUrl ttl ${ttlSeconds} out of 1..${cfg.signedUrlMaxTtlSeconds}`,
          retryable: false,
        }),
      );
    }
    const artifactIdStr = artifactId as unknown as string;
    const rowRes = await withTenant(pool, tenantIdStr, async (sql) => {
      try {
        const unsafe = (sql as unknown as { unsafe: (q: string, p: unknown[]) => Promise<Record<string, unknown>[]> }).unsafe;
        const rows = await unsafe('SELECT * FROM artifacts WHERE artifact_id=$1', [artifactIdStr]);
        return ok(rows);
      } catch (e) {
        return err(
          makeError({
            class: 'internal',
            code: 'data.query_failed',
            userMessage: 'Internal error.',
            operatorDetail: `postgres signedUrl lookup failed: ${String((e as { message?: string })?.message ?? e)}`,
            retryable: false,
            cause: e,
          }),
        );
      }
    });
    if (rowRes.status === 'error') return rowRes as unknown as Result<string>;
    const rows = (rowRes as { status: 'ok'; value: Record<string, unknown>[] }).value;
    if (rows.length === 0) {
      return err(
        makeError({
          class: 'not_found',
          code: 'data.artifact_not_found',
          userMessage: 'File not found.',
          operatorDetail: `FilesPort signedUrl: artifact ${artifactIdStr} not found`,
          retryable: false,
        }),
      );
    }
    const row = rows[0] as Record<string, unknown>;
    if ((row['tenant_id'] as string) !== tenantIdStr) {
      return err(
        makeError({
          class: 'not_found',
          code: 'data.artifact_not_found',
          userMessage: 'File not found.',
          operatorDetail: `FilesPort signedUrl: artifact ${artifactIdStr} not found (tenant mask)`,
          retryable: false,
        }),
      );
    }
    const s3Key = row['key'] as string;
    try {
      const url = await presignGetSignedUrl(s3 as unknown as Parameters<typeof presignGetSignedUrl>[0], new GetObjectCommand({ Bucket: bucket, Key: s3Key }) as unknown as Parameters<typeof presignGetSignedUrl>[1], { expiresIn: ttlSeconds });
      return ok(url);
    } catch (e) {
      return err(
        makeError({
          class: 'upstream_unavailable',
          code: 'data.object_store_unavailable',
          userMessage: 'File service temporarily unavailable.',
          operatorDetail: `FilesPort signedUrl presign failed: ${String((e as { message?: string })?.message ?? e)}`,
          retryable: true,
          cause: e,
        }),
      );
    }
  }

  async function list(prefix: string): Promise<Result<ArtifactReference[]>> {
    if (typeof prefix !== 'string' || prefix.length > 512) {
      return err(
        makeError({
          class: 'validation',
          code: 'data.invalid_key',
          userMessage: 'Invalid key.',
          operatorDetail: `FilesPort list: invalid prefix length ${prefix?.length}`,
          retryable: false,
        }),
      );
    }
    if (prefix.includes('..') || prefix.includes('//')) {
      return err(
        makeError({
          class: 'validation',
          code: 'data.invalid_key',
          userMessage: 'Invalid key.',
          operatorDetail: `FilesPort list: prefix contains .. or //`,
          retryable: false,
        }),
      );
    }
    const nsPrefix = makeNsPrefix(prefix);
    let s3List: { Contents?: { Key?: string }[] };
    try {
      s3List = (await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: nsPrefix, MaxKeys: 1000 }))) as unknown as typeof s3List;
    } catch (e) {
      return err(
        makeError({
          class: 'upstream_unavailable',
          code: 'data.object_store_unavailable',
          userMessage: 'File service temporarily unavailable.',
          operatorDetail: `FilesPort list S3 failed: ${String((e as { message?: string })?.message ?? e)}`,
          retryable: true,
          cause: e,
        }),
      );
    }
    const contents = s3List.Contents ?? [];
    if (contents.length === 0) return ok([]);
    const keys = contents.map((c) => c.Key).filter((k): k is string => typeof k === 'string');
    const rowsRes = await withTenant(pool, tenantIdStr, async (sql) => {
      try {
        const unsafe = (sql as unknown as { unsafe: (q: string, p: unknown[]) => Promise<Record<string, unknown>[]> }).unsafe;
        const rows = await unsafe('SELECT * FROM artifacts WHERE tenant_id=$1 AND product_id=$2', [tenantIdStr, productIdStr]);
        return ok(rows);
      } catch (e) {
        return err(
          makeError({
            class: 'internal',
            code: 'data.query_failed',
            userMessage: 'Internal error.',
            operatorDetail: `postgres list artifacts failed: ${String((e as { message?: string })?.message ?? e)}`,
            retryable: false,
            cause: e,
          }),
        );
      }
    });
    if (rowsRes.status === 'error') return rowsRes as unknown as Result<ArtifactReference[]>;
    const dbRows = (rowsRes as { status: 'ok'; value: Record<string, unknown>[] }).value;
    const byKey = new Map<string, Record<string, unknown>>();
    for (const r of dbRows) byKey.set(r['key'] as string, r);
    const refs: ArtifactReference[] = [];
    for (const k of keys) {
      const row = byKey.get(k);
      if (!row) continue;
      if ((row['tenant_id'] as string) !== tenantIdStr) continue;
      const base: ArtifactReference = {
        artifactId: row['artifact_id'] as unknown as ArtifactId,
        tenantId: row['tenant_id'] as unknown as TenantId,
        productId: row['product_id'] as unknown as ProductId,
        key: row['key'] as string,
        contentType: row['content_type'] as string,
        sizeBytes: Number(row['size_bytes']),
        checksumSha256: row['checksum_sha256'] as string,
        retentionClass: row['retention_class'] as RetentionClass,
        maxSignedTtlSeconds: Number(row['max_signed_ttl_seconds']),
      };
      const runIdVal = row['run_id'] as unknown as string | null;
      if (runIdVal) {
        (base as unknown as Record<string, unknown>)['runId'] = runIdVal;
      }
      refs.push(base);
    }
    return ok(refs);
  }

  const base: FilesPort = { put, get, signedUrl, list };
  return cfg.largeUpload === undefined ? base : { ...base, ...createLargeFiles(pool, s3, cfg, clock, ids, tenantId, productId) };
}
