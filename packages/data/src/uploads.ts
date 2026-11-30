// @fp/data uploads - HOST-14, DATA-11 (DP-EXT-DATA)
import { createHash } from 'node:crypto';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-presigner';
import type { DataLayer } from './index.js';
import { getInternals } from './internals.js';
import { withTenantTransaction } from './tenant-tx.js';

export const UPLOAD_RESERVATION_TTL_SECONDS = 900;
const SHA256_RE = /^[0-9a-f]{64}$/;

function assertPositiveInt(name: string, value: number): void {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new RangeError(`data.upload_invalid_input: ${name} must be a positive integer`);
  }
}

export async function reserveUpload(
  data: DataLayer,
  input: { tenantId: string; bytes: number; maxBytes: number; storageCapBytes: number },
): Promise<{ ok: true; reservationId: string; uploadUrl: string } | { ok: false; reason: 'too-large' | 'over-storage' }> {
  assertPositiveInt('bytes', input.bytes);
  assertPositiveInt('maxBytes', input.maxBytes);
  assertPositiveInt('storageCapBytes', input.storageCapBytes);
  if (input.bytes > input.maxBytes) return { ok: false, reason: 'too-large' };
  const { clock, ids, s3, bucket } = getInternals(data);
  const now = clock.now();
  const nowIso = now.toISOString();
  const expiresIso = new Date(now.getTime() + UPLOAD_RESERVATION_TTL_SECONDS * 1000).toISOString();
  const decision = await withTenantTransaction(data, input.tenantId, async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [input.tenantId]);
    const rows = await tx.query<{ used: string }>(
      "SELECT COALESCE(SUM(bytes), 0) AS used FROM upload_reservations WHERE tenant_id = $1 AND (state = 'committed' OR (state = 'reserved' AND expires_at > $2))",
      [input.tenantId, nowIso],
    );
    const used = Number(rows[0]?.used ?? 0);
    if (used + input.bytes > input.storageCapBytes) return null;
    const reservationId = ids.next('upl');
    const objectKey = `t/${input.tenantId}/uploads/${reservationId}`;
    await tx.query(
      "INSERT INTO upload_reservations (reservation_id, tenant_id, object_key, bytes, state, created_at, expires_at) VALUES ($1, $2, $3, $4, 'reserved', $5, $6)",
      [reservationId, input.tenantId, objectKey, input.bytes, nowIso, expiresIso],
    );
    return { reservationId, objectKey };
  });
  if (decision === null) return { ok: false, reason: 'over-storage' };
  const uploadUrl = await getSignedUrl(
    s3 as unknown as Parameters<typeof getSignedUrl>[0],
    new PutObjectCommand({ Bucket: bucket, Key: decision.objectKey }) as unknown as Parameters<typeof getSignedUrl>[1],
    { expiresIn: UPLOAD_RESERVATION_TTL_SECONDS },
  );
  return { ok: true, reservationId: decision.reservationId, uploadUrl };
}

type ReservationRow = { object_key: string; bytes: string; state: string; sha256_hex: string | null; expires_at: string | Date };

export async function commitUpload(
  data: DataLayer,
  input: { tenantId: string; reservationId: string; sha256Hex: string; bytes: number },
): Promise<{ ok: true; objectKey: string } | { ok: false; reason: 'missing' | 'size-mismatch' | 'hash-mismatch' }> {
  if (!SHA256_RE.test(input.sha256Hex)) return { ok: false, reason: 'hash-mismatch' };
  if (!Number.isSafeInteger(input.bytes) || input.bytes < 1) return { ok: false, reason: 'size-mismatch' };
  const { clock, s3, bucket } = getInternals(data);
  const row = await withTenantTransaction(data, input.tenantId, async (tx) => {
    const rows = await tx.query<ReservationRow>(
      'SELECT object_key, bytes, state, sha256_hex, expires_at FROM upload_reservations WHERE tenant_id = $1 AND reservation_id = $2',
      [input.tenantId, input.reservationId],
    );
    return rows[0] ?? null;
  });
  if (row === null) return { ok: false, reason: 'missing' };
  const reservedBytes = Number(row.bytes);
  if (row.state === 'committed') {
    if (row.sha256_hex !== input.sha256Hex) return { ok: false, reason: 'hash-mismatch' };
    if (reservedBytes !== input.bytes) return { ok: false, reason: 'size-mismatch' };
    return { ok: true, objectKey: row.object_key };
  }
  if (row.state !== 'reserved') return { ok: false, reason: 'missing' };
  if (new Date(row.expires_at).getTime() <= clock.now().getTime()) return { ok: false, reason: 'missing' };
  if (input.bytes !== reservedBytes) return { ok: false, reason: 'size-mismatch' };
  let body: Uint8Array;
  try {
    const res = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: row.object_key }));
    body = await (res.Body as unknown as { transformToByteArray(): Promise<Uint8Array> }).transformToByteArray();
  } catch (e) {
    const meta = e as { name?: string; $metadata?: { httpStatusCode?: number } };
    if (meta.name === 'NoSuchKey' || meta.$metadata?.httpStatusCode === 404) return { ok: false, reason: 'missing' };
    throw e;
  }
  const failure: 'size-mismatch' | 'hash-mismatch' | null =
    body.length !== reservedBytes
      ? 'size-mismatch'
      : createHash('sha256').update(body).digest('hex') !== input.sha256Hex
        ? 'hash-mismatch'
        : null;
  if (failure !== null) {
    await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: row.object_key }));
    await withTenantTransaction(data, input.tenantId, async (tx) => {
      await tx.query("UPDATE upload_reservations SET state = 'rejected' WHERE tenant_id = $1 AND reservation_id = $2 AND state = 'reserved'", [input.tenantId, input.reservationId]);
    });
    return { ok: false, reason: failure };
  }
  await withTenantTransaction(data, input.tenantId, async (tx) => {
    await tx.query(
      "UPDATE upload_reservations SET state = 'committed', sha256_hex = $3, committed_at = $4 WHERE tenant_id = $1 AND reservation_id = $2 AND state = 'reserved'",
      [input.tenantId, input.reservationId, input.sha256Hex, clock.now().toISOString()],
    );
  });
  return { ok: true, objectKey: row.object_key };
}

export async function storageUsedBytes(data: DataLayer, tenantId: string): Promise<number> {
  return withTenantTransaction(data, tenantId, async (tx) => {
    const rows = await tx.query<{ used: string }>(
      "SELECT COALESCE(SUM(bytes), 0) AS used FROM upload_reservations WHERE tenant_id = $1 AND state = 'committed'",
      [tenantId],
    );
    return Number(rows[0]?.used ?? 0);
  });
}

export async function releaseUpload(data: DataLayer, input: { tenantId: string; objectKey: string }): Promise<{ released: boolean }> {
  const { s3, bucket } = getInternals(data);
  const released = await withTenantTransaction(data, input.tenantId, async (tx) => {
    const rows = await tx.query<{ reservation_id: string }>(
      "UPDATE upload_reservations SET state = 'released' WHERE tenant_id = $1 AND object_key = $2 AND state = 'committed' RETURNING reservation_id",
      [input.tenantId, input.objectKey],
    );
    return rows.length === 1;
  });
  if (released) await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: input.objectKey }));
  return { released };
}
