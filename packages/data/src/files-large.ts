// @fp/data large files (DP-ARTIFACT-LARGE): resumable S3 multipart upload, range reads, removal of one artifact.
import type { FilesPort, ArtifactReference, RetentionClass, UploadSession, UploadedPart, RangeRead } from '@fp/contract';
import type { TenantId, ProductId, ArtifactId, Clock, IdGenerator, Result } from '@fp/kernel';
import { ok, err, makeError } from '@fp/kernel';
import type postgres from 'postgres';
import { createHash } from 'node:crypto';
import type { S3Client } from '@aws-sdk/client-s3';
import {
  CreateMultipartUploadCommand,
  UploadPartCommand,
  ListPartsCommand,
  CompleteMultipartUploadCommand,
  AbortMultipartUploadCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { withTenant } from './connection.js';
import type { DataConfig } from './files.js';

export interface LargeUploadConfig {
  maxBytes: number;
  partBytes: number;
  sessionTtlSeconds: number;
  allowedMimeTypes: string[];
}

const RETENTION: RetentionClass[] = ['ephemeral_24h', 'short_30d', 'standard_1y', 'contractual_7y', 'clinical_20y', 'until_deletion'];
const MAX_SPAN = 33554432;
const MAX_PARTS = 10000;
type Row = Record<string, unknown>;
type Unsafe = (q: string, p: unknown[]) => Promise<Row[]>;
type BodyLike = { transformToByteArray?: () => Promise<Uint8Array> } & Partial<AsyncIterable<Uint8Array>> & Partial<Uint8Array>;

function fail(cls: 'validation' | 'not_found' | 'internal' | 'upstream_unavailable', code: string, userMessage: string, detail: string, cause?: unknown): Result<never> {
  return err(makeError({ class: cls, code, userMessage, operatorDetail: detail, retryable: cls === 'upstream_unavailable', ...(cause === undefined ? {} : { cause }) }));
}

function storeDown(op: string, e: unknown): Result<never> {
  return fail('upstream_unavailable', 'data.object_store_unavailable', 'File service temporarily unavailable.', `FilesPort ${op} S3 failed: ${String((e as { message?: string })?.message ?? e)}`, e);
}

function queryDown(op: string, e: unknown): Result<never> {
  return fail('internal', 'data.query_failed', 'Internal error.', `postgres ${op} failed: ${String((e as { message?: string })?.message ?? e)}`, e);
}

const bad = (cls: 'validation', code: string, userMessage: string, detail: string): Result<never> => fail(cls, code, userMessage, detail);

function ascii(head: Uint8Array, from: number, text: string): boolean {
  for (let i = 0; i < text.length; i++) if (head[from + i] !== text.charCodeAt(i)) return false;
  return true;
}

function sniffContainer(head: Uint8Array): string | null {
  if (head.length >= 12 && ascii(head, 4, 'ftyp')) {
    if (ascii(head, 8, 'qt  ')) return 'video/quicktime';
    if (ascii(head, 8, 'avif') || ascii(head, 8, 'avis')) return 'image/avif';
    return 'video/mp4';
  }
  if (head.length >= 8 && (ascii(head, 4, 'moov') || ascii(head, 4, 'mdat'))) return 'video/quicktime';
  if (head.length >= 4 && head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return 'video/webm';
  if (head.length >= 12 && ascii(head, 0, 'RIFF') && ascii(head, 8, 'WAVE')) return 'audio/wav';
  if (head.length >= 12 && ascii(head, 0, 'RIFF') && ascii(head, 8, 'WEBP')) return 'image/webp';
  return null;
}

function sniffSimple(head: Uint8Array): string | null {
  if (head.length >= 3 && ascii(head, 0, 'ID3')) return 'audio/mpeg';
  if (head.length >= 2 && head[0] === 0xff && ((head[1] as number) & 0xe0) === 0xe0) return 'audio/mpeg';
  if (head.length >= 8 && head[0] === 0x89 && ascii(head, 1, 'PNG') && head[4] === 0x0d && head[5] === 0x0a && head[6] === 0x1a && head[7] === 0x0a) return 'image/png';
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'image/jpeg';
  if (head.length >= 4 && ascii(head, 0, '%PDF')) return 'application/pdf';
  return null;
}

function sniffText(head: Uint8Array): string | null {
  if (head.includes(0)) return null;
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(head, { stream: true });
  } catch {
    return null;
  }
  if (/^﻿?\s*(?:<\?xml[^>]*\?>\s*|<!--[\s\S]*?-->\s*)*<svg/i.test(text)) return 'image/svg+xml';
  return 'text/plain';
}

export function sniffLargeType(head: Uint8Array): string | null {
  if (head.length === 0) return null;
  return sniffContainer(head) ?? sniffSimple(head) ?? sniffText(head);
}

const MP4_FAMILY = ['video/mp4', 'video/quicktime', 'audio/mp4'];

function typeAgrees(declared: string, sniffed: string | null): boolean {
  if (sniffed === null) return false;
  if (MP4_FAMILY.includes(declared)) return sniffed === 'video/mp4' || sniffed === 'video/quicktime';
  return sniffed === declared;
}

async function bytesOf(body: unknown): Promise<Uint8Array> {
  const b = body as BodyLike | undefined;
  if (b && typeof b.transformToByteArray === 'function') return b.transformToByteArray();
  if (b instanceof Uint8Array) return b;
  if (b && typeof b[Symbol.asyncIterator] === 'function') {
    const chunks: Uint8Array[] = [];
    for await (const chunk of b as AsyncIterable<Uint8Array>) chunks.push(chunk);
    return Buffer.concat(chunks);
  }
  return new Uint8Array(0);
}

async function digestOf(body: unknown): Promise<string> {
  const hash = createHash('sha256');
  const b = body as BodyLike | undefined;
  if (b && typeof b[Symbol.asyncIterator] === 'function') {
    for await (const chunk of b as AsyncIterable<Uint8Array>) hash.update(chunk);
  } else {
    hash.update(await bytesOf(body));
  }
  return hash.digest('hex');
}

const unquote = (etag: string | undefined): string => (etag ?? '').replace(/"/g, '');

export function createLargeFiles(
  pool: ReturnType<typeof postgres>,
  s3: S3Client,
  cfg: DataConfig,
  clock: Clock,
  ids: IdGenerator,
  tenantId: TenantId,
  productId: ProductId,
): Pick<FilesPort, 'beginUpload' | 'putPart' | 'listParts' | 'completeUpload' | 'abortUpload' | 'getRange' | 'remove'> {
  const tenant = tenantId as unknown as string;
  const product = productId as unknown as string;
  const bucket = cfg.objectStore.bucket;
  const large = cfg.largeUpload;

  const sqlRows = (op: string, q: string, p: unknown[]): Promise<Result<Row[]>> =>
    withTenant(pool, tenant, async (sql) => {
      try {
        return ok(await (sql as unknown as { unsafe: Unsafe }).unsafe(q, p));
      } catch (e) {
        return queryDown(op, e);
      }
    });

  const sessionOf = (row: Row): UploadSession => ({
    uploadId: row['upload_id'] as string,
    key: row['s3_key'] as string,
    partSizeBytes: Number(row['part_size_bytes']),
    partCount: Number(row['part_count']),
    expiresAt: new Date(row['expires_at'] as string | Date).toISOString(),
  });

  async function loadSession(op: string, uploadId: string, openOnly: boolean): Promise<Result<Row>> {
    const rows = await sqlRows(op, 'SELECT * FROM artifact_uploads WHERE upload_id=$1', [uploadId]);
    if (rows.status === 'error') return rows as unknown as Result<Row>;
    const row = (rows as { value: Row[] }).value[0];
    if (!row || row['tenant_id'] !== tenant || (openOnly && row['status'] !== 'open')) {
      return fail('not_found', 'data.upload_not_found', 'Upload not found.', `FilesPort ${op}: upload ${uploadId} not found or not open`);
    }
    if (openOnly && new Date(row['expires_at'] as string | Date).getTime() < clock.now().getTime()) {
      return fail('validation', 'data.upload_expired', 'This upload expired.', `FilesPort ${op}: upload ${uploadId} expired`);
    }
    return ok(row);
  }

  async function loadArtifact(op: string, artifactId: string): Promise<Result<Row>> {
    const rows = await sqlRows(op, 'SELECT * FROM artifacts WHERE artifact_id=$1', [artifactId]);
    if (rows.status === 'error') return rows as unknown as Result<Row>;
    const row = (rows as { value: Row[] }).value[0];
    if (!row || row['tenant_id'] !== tenant) {
      return fail('not_found', 'data.artifact_not_found', 'File not found.', `FilesPort ${op}: artifact ${artifactId} not found`);
    }
    return ok(row);
  }

  async function setStatus(uploadId: string, status: 'completed' | 'aborted'): Promise<void> {
    await sqlRows('upload status', 'UPDATE artifact_uploads SET status=$2 WHERE upload_id=$1', [uploadId, status]);
  }

  async function s3Parts(row: Row): Promise<Result<UploadedPart[]>> {
    const parts: UploadedPart[] = [];
    let marker: string | undefined;
    try {
      for (;;) {
        const page = (await s3.send(
          new ListPartsCommand({ Bucket: bucket, Key: row['s3_key'] as string, UploadId: row['s3_upload_id'] as string, ...(marker === undefined ? {} : { PartNumberMarker: marker }) }),
        )) as { Parts?: { PartNumber?: number; ETag?: string; Size?: number }[]; IsTruncated?: boolean; NextPartNumberMarker?: string };
        for (const p of page.Parts ?? []) parts.push({ partNumber: Number(p.PartNumber), etag: unquote(p.ETag), sizeBytes: Number(p.Size) });
        if (page.IsTruncated !== true) break;
        marker = String(page.NextPartNumberMarker);
      }
    } catch (e) {
      return storeDown('listParts', e);
    }
    return ok(parts.sort((a, b) => a.partNumber - b.partNumber));
  }

  function checkBegin(key: string, meta: { contentType: string; retentionClass: RetentionClass; sizeBytes: number; sha256: string }, l: LargeUploadConfig): Result<never> | null {
    if (typeof key !== 'string' || key.length < 1 || key.length > 512 || key.includes('..') || key.includes('//')) return bad('validation', 'data.invalid_key', 'Invalid key.', `FilesPort beginUpload: invalid key length ${key?.length}`);
    if (!l.allowedMimeTypes.includes(meta.contentType)) return bad('validation', 'data.mime_not_allowed', 'Upload type not allowed.', `FilesPort beginUpload: mime not allowed ${meta.contentType}`);
    if (!RETENTION.includes(meta.retentionClass)) return bad('validation', 'data.invalid_retention_class', 'Invalid retention class.', `FilesPort beginUpload: invalid retentionClass ${meta.retentionClass}`);
    if (!Number.isInteger(meta.sizeBytes) || meta.sizeBytes < 1 || meta.sizeBytes > l.maxBytes) return bad('validation', 'data.upload_too_large', 'File exceeds maximum size.', `FilesPort beginUpload: size ${meta.sizeBytes} outside 1..${l.maxBytes}`);
    if (typeof meta.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(meta.sha256)) return bad('validation', 'data.invalid_checksum', 'Invalid checksum.', 'FilesPort beginUpload: sha256 is not 64 lowercase hex characters');
    if (Math.ceil(meta.sizeBytes / l.partBytes) > MAX_PARTS) return bad('validation', 'data.upload_too_large', 'File exceeds maximum size.', `FilesPort beginUpload: more than ${MAX_PARTS} parts`);
    return null;
  }

  const beginUpload: NonNullable<FilesPort['beginUpload']> = async (key, meta) => {
    if (large === undefined) return fail('validation', 'data.large_upload_disabled', 'Large uploads are not enabled.', 'FilesPort beginUpload: largeUpload is not configured');
    const refused = checkBegin(key, meta, large);
    if (refused) return refused;
    const nsKey = `t/${tenant}/p/${product}/${key}`;
    const partCount = Math.ceil(meta.sizeBytes / large.partBytes);
    let s3UploadId: string;
    try {
      const started = (await s3.send(new CreateMultipartUploadCommand({ Bucket: bucket, Key: nsKey, ContentType: meta.contentType }))) as { UploadId?: string };
      s3UploadId = String(started.UploadId);
    } catch (e) {
      return storeDown('beginUpload', e);
    }
    const uploadId = ids.next('upl');
    const expiresAt = new Date(clock.now().getTime() + large.sessionTtlSeconds * 1000).toISOString();
    const saved = await sqlRows(
      'insert upload',
      'INSERT INTO artifact_uploads(upload_id, tenant_id, product_id, key, s3_key, s3_upload_id, content_type, size_bytes, checksum_sha256, retention_class, part_size_bytes, part_count, status, expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',
      [uploadId, tenant, product, key, nsKey, s3UploadId, meta.contentType, meta.sizeBytes, meta.sha256, meta.retentionClass, large.partBytes, partCount, 'open', expiresAt],
    );
    if (saved.status === 'error') return saved as unknown as Result<UploadSession>;
    return ok({ uploadId, key: nsKey, partSizeBytes: large.partBytes, partCount, expiresAt });
  };

  const putPart: NonNullable<FilesPort['putPart']> = async (uploadId, partNumber, body) => {
    const loaded = await loadSession('putPart', uploadId, true);
    if (loaded.status === 'error') return loaded as unknown as Result<UploadedPart>;
    const row = (loaded as { value: Row }).value;
    const count = Number(row['part_count']);
    const size = Number(row['part_size_bytes']);
    const expected = partNumber === count ? Number(row['size_bytes']) - (count - 1) * size : size;
    if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > count || body.length !== expected) {
      return bad('validation', 'data.invalid_part', 'That part is not valid.', `FilesPort putPart: part ${partNumber} of ${count} with ${body.length} bytes, expected ${expected}`);
    }
    const checksum = createHash('sha256').update(body).digest('base64');
    try {
      const sent = (await s3.send(
        new UploadPartCommand({ Bucket: bucket, Key: row['s3_key'] as string, UploadId: row['s3_upload_id'] as string, PartNumber: partNumber, Body: body, ChecksumSHA256: checksum }),
      )) as { ETag?: string };
      return ok({ partNumber, etag: unquote(sent.ETag), sizeBytes: body.length });
    } catch (e) {
      return storeDown('putPart', e);
    }
  };

  const listParts: NonNullable<FilesPort['listParts']> = async (uploadId) => {
    const loaded = await loadSession('listParts', uploadId, true);
    if (loaded.status === 'error') return loaded as unknown as Result<{ session: UploadSession; parts: UploadedPart[] }>;
    const row = (loaded as { value: Row }).value;
    const parts = await s3Parts(row);
    if (parts.status === 'error') return parts as unknown as Result<{ session: UploadSession; parts: UploadedPart[] }>;
    return ok({ session: sessionOf(row), parts: (parts as { value: UploadedPart[] }).value });
  };

  async function discard(row: Row): Promise<void> {
    try {
      await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: row['s3_key'] as string }));
    } catch {
      // the session is marked aborted either way; the bucket's lifecycle rule is the backstop
    }
    await setStatus(row['upload_id'] as string, 'aborted');
  }

  async function verifyStored(row: Row): Promise<Result<undefined>> {
    const key = row['s3_key'] as string;
    try {
      const first = (await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key, Range: 'bytes=0-15' }))) as { Body?: unknown };
      if (!typeAgrees(row['content_type'] as string, sniffLargeType(await bytesOf(first.Body)))) {
        await discard(row);
        return fail('validation', 'data.type_validation_failed', 'The file content does not match its type.', `FilesPort completeUpload: bytes do not match ${row['content_type']}`);
      }
      const whole = (await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }))) as { Body?: unknown };
      if ((await digestOf(whole.Body)) !== row['checksum_sha256']) {
        await discard(row);
        return fail('validation', 'data.checksum_mismatch', 'The file does not match its checksum.', 'FilesPort completeUpload: streamed digest differs from the declared one');
      }
    } catch (e) {
      return storeDown('completeUpload verify', e);
    }
    return ok(undefined);
  }

  async function checkPartList(row: Row, parts: { partNumber: number; etag: string }[]): Promise<Result<undefined>> {
    const listed = await s3Parts(row);
    if (listed.status === 'error') return listed as unknown as Result<undefined>;
    const stored = new Map((listed as { value: UploadedPart[] }).value.map((p) => [p.partNumber, p.etag]));
    const count = Number(row['part_count']);
    const complete = parts.length === count && parts.every((p, i) => p.partNumber === i + 1 && unquote(p.etag) === stored.get(p.partNumber));
    return complete ? ok(undefined) : bad('validation', 'data.invalid_part', 'The parts do not match the upload.', `FilesPort completeUpload: part list does not match the ${count} stored parts`);
  }

  const completeUpload: NonNullable<FilesPort['completeUpload']> = async (uploadId, parts) => {
    const loaded = await loadSession('completeUpload', uploadId, true);
    if (loaded.status === 'error') return loaded as unknown as Result<ArtifactReference>;
    const row = (loaded as { value: Row }).value;
    const listed = await checkPartList(row, parts);
    if (listed.status === 'error') return listed as unknown as Result<ArtifactReference>;
    try {
      await s3.send(
        new CompleteMultipartUploadCommand({
          Bucket: bucket,
          Key: row['s3_key'] as string,
          UploadId: row['s3_upload_id'] as string,
          MultipartUpload: { Parts: parts.map((p) => ({ PartNumber: p.partNumber, ETag: p.etag })) },
        }),
      );
    } catch (e) {
      return storeDown('completeUpload', e);
    }
    const verified = await verifyStored(row);
    if (verified.status === 'error') return verified as unknown as Result<ArtifactReference>;
    const artifactId = ids.next('art');
    const key = row['key'] as string;
    const runMatch = /^runs\/([A-Za-z0-9_-]{3,64})\//.exec(key);
    const saved = await sqlRows(
      'insert artifact',
      'INSERT INTO artifacts(artifact_id, tenant_id, product_id, run_id, key, content_type, size_bytes, checksum_sha256, retention_class, max_signed_ttl_seconds, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
      [artifactId, tenant, product, runMatch === null ? null : runMatch[1], row['s3_key'], row['content_type'], Number(row['size_bytes']), row['checksum_sha256'], row['retention_class'], cfg.signedUrlMaxTtlSeconds, clock.now().toISOString()],
    );
    if (saved.status === 'error') return saved as unknown as Result<ArtifactReference>;
    await setStatus(uploadId, 'completed');
    return ok({
      artifactId: artifactId as unknown as ArtifactId,
      tenantId,
      productId,
      key: row['s3_key'] as string,
      contentType: row['content_type'] as string,
      sizeBytes: Number(row['size_bytes']),
      checksumSha256: row['checksum_sha256'] as string,
      retentionClass: row['retention_class'] as RetentionClass,
      maxSignedTtlSeconds: cfg.signedUrlMaxTtlSeconds,
    });
  };

  const abortUpload: NonNullable<FilesPort['abortUpload']> = async (uploadId) => {
    const loaded = await loadSession('abortUpload', uploadId, false);
    if (loaded.status === 'error') return loaded as unknown as Result<{ aborted: boolean }>;
    const row = (loaded as { value: Row }).value;
    if (row['status'] !== 'open') return ok({ aborted: false });
    try {
      await s3.send(new AbortMultipartUploadCommand({ Bucket: bucket, Key: row['s3_key'] as string, UploadId: row['s3_upload_id'] as string }));
    } catch (e) {
      return storeDown('abortUpload', e);
    }
    await setStatus(uploadId, 'aborted');
    return ok({ aborted: true });
  };

  const getRange: NonNullable<FilesPort['getRange']> = async (artifactId, start, endInclusive) => {
    const loaded = await loadArtifact('getRange', artifactId as unknown as string);
    if (loaded.status === 'error') return loaded as unknown as Result<RangeRead>;
    const row = (loaded as { value: Row }).value;
    const total = Number(row['size_bytes']);
    if (!Number.isInteger(start) || !Number.isInteger(endInclusive) || start < 0 || start > endInclusive || start >= total) {
      return bad('validation', 'data.range_not_satisfiable', 'That part of the file is not available.', `FilesPort getRange: ${start}-${endInclusive} of ${total}`);
    }
    const end = Math.min(endInclusive, total - 1);
    if (end - start + 1 > MAX_SPAN) return bad('validation', 'data.range_too_large', 'That part of the file is too large.', `FilesPort getRange: span above ${MAX_SPAN}`);
    try {
      const got = (await s3.send(new GetObjectCommand({ Bucket: bucket, Key: row['key'] as string, Range: `bytes=${start}-${end}` }))) as { Body?: unknown };
      return ok({ bytes: await bytesOf(got.Body), start, end, totalBytes: total, contentType: row['content_type'] as string });
    } catch (e) {
      return storeDown('getRange', e);
    }
  };

  const remove: NonNullable<FilesPort['remove']> = async (artifactId) => {
    const loaded = await loadArtifact('remove', artifactId as unknown as string);
    if (loaded.status === 'error') return loaded as unknown as Result<{ removed: boolean }>;
    const row = (loaded as { value: Row }).value;
    try {
      await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: row['key'] as string }));
    } catch (e) {
      return storeDown('remove', e);
    }
    const gone = await sqlRows('delete artifact', 'DELETE FROM artifacts WHERE artifact_id=$1', [artifactId as unknown as string]);
    if (gone.status === 'error') return gone as unknown as Result<{ removed: boolean }>;
    return ok({ removed: true });
  };

  return { beginUpload, putPart, listParts, completeUpload, abortUpload, getRange, remove };
}
