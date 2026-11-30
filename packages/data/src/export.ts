// @fp/data export — tenant export as zip artifact per DP-DATA §6 Alg-09
// export run timeoutMs: 604800000 (7 days) window 7 days — DurableEngine run timeout for exportTenant
import { createHash } from 'node:crypto';
import type { Result } from '@fp/kernel';
import { ok, err, makeError } from '@fp/kernel';
import type { Clock, IdGenerator, TenantId } from '@fp/kernel';
import type { ArtifactReference, EntityDeclaration } from '@fp/contract';
import type { S3Client } from '@aws-sdk/client-s3';
import { PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import JSZip from 'jszip';
import postgres from 'postgres';
import type { DataConfig } from './files.js';
import { withTenant } from './connection.js';

function extFromContentType(ct: string): string {
  if (ct === 'application/pdf') return 'pdf';
  if (ct === 'image/png') return 'png';
  if (ct === 'image/jpeg') return 'jpg';
  if (ct === 'text/plain') return 'txt';
  return 'bin';
}

export async function exportTenant(
  pool: ReturnType<typeof postgres>,
  s3: S3Client,
  cfg: DataConfig,
  clock: Clock,
  ids: IdGenerator,
  tenantId: TenantId,
  entityMap: ReadonlyMap<string, EntityDeclaration>,
): Promise<Result<ArtifactReference>> {
  const tenantIdStr = tenantId as unknown as string;
  if (typeof tenantIdStr !== 'string' || tenantIdStr.length < 3 || tenantIdStr.length > 64 || !/^[a-z0-9][a-z0-9_-]{2,63}$/.test(tenantIdStr)) {
    return err(makeError({ class: 'validation', code: 'data.invalid_tenant_id', userMessage: 'Invalid tenant.', operatorDetail: `exportTenant: tenantId must be 3..64 chars`, retryable: false }));
  }

  // platform query: SELECT * FROM data_entities WHERE in_export=true
  let exportEntities: { name: string; owning_product_id: string; retention_class: string }[] = [];
  try {
    const unsafe = (pool as unknown as { unsafe: (q: string, p: unknown[]) => Promise<unknown[]> }).unsafe;
    const rows = (await unsafe('SELECT * FROM data_entities WHERE in_export=true', [])) as unknown as Record<string, unknown>[];
    if (Array.isArray(rows) && rows.length > 0 && rows[0]!['name'] !== undefined) {
      exportEntities = rows.map((r) => ({
        name: String(r['name']),
        owning_product_id: String(r['owning_product_id'] ?? r['owningProductId'] ?? ''),
        retention_class: String(r['retention_class'] ?? r['retentionClass'] ?? ''),
      }));
    } else {
      // fallback to entityMap filtering
      for (const [name, decl] of entityMap) {
        if (decl.inExport) exportEntities.push({ name, owning_product_id: String(decl.owningProductId), retention_class: String(decl.retentionClass) });
      }
    }
  } catch {
    // fallback to entityMap
    for (const [name, decl] of entityMap) {
      if (decl.inExport) exportEntities.push({ name, owning_product_id: String(decl.owningProductId), retention_class: String(decl.retentionClass) });
    }
  }
  // ensure we use entityMap as source of truth for inExport if DB query empty; already handled
  if (exportEntities.length === 0) {
    for (const [name, decl] of entityMap) {
      if (decl.inExport && !exportEntities.some((e) => e.name === name)) {
        exportEntities.push({ name, owning_product_id: String(decl.owningProductId), retention_class: String(decl.retentionClass) });
      }
    }
  }

  const entityRows = new Map<string, Record<string, unknown>[]>();
  for (const ent of exportEntities) {
    const rows: Record<string, unknown>[] = [];
    let offset = 0;
    while (true) {
      const pageRes = await withTenant(pool, tenantIdStr, async (sql) => {
        try {
          const unsafe = (sql as unknown as { unsafe: (q: string, p: unknown[]) => Promise<Record<string, unknown>[]> }).unsafe;
          const page = await unsafe(`SELECT * FROM "${ent.name}" WHERE tenant_id=$1 LIMIT 1000 OFFSET $2`, [tenantIdStr, offset]);
          return ok(page);
        } catch (e) {
          return err(makeError({ class: 'internal', code: 'data.query_failed', userMessage: 'Internal error.', operatorDetail: `exportTenant select ${ent.name} failed: ${String((e as { message?: string })?.message ?? e)}`, retryable: false, cause: e }));
        }
      });
      if (pageRes.status === 'error') return pageRes as unknown as Result<ArtifactReference>;
      if (pageRes.status === 'degraded') return pageRes as unknown as Result<ArtifactReference>;
      const pageRows = (pageRes as { status: 'ok'; value: Record<string, unknown>[] }).value;
      if (!pageRows || pageRows.length === 0) break;
      rows.push(...pageRows);
      if (pageRows.length < 1000) break;
      offset += 1000;
    }
    entityRows.set(ent.name, rows);
  }

  // artifacts metadata
  let artifactRows: Record<string, unknown>[] = [];
  const artRes = await withTenant(pool, tenantIdStr, async (sql) => {
    try {
      const unsafe = (sql as unknown as { unsafe: (q: string, p: unknown[]) => Promise<Record<string, unknown>[]> }).unsafe;
      const rows = await unsafe('SELECT * FROM artifacts WHERE tenant_id=$1', [tenantIdStr]);
      return ok(rows);
    } catch (e) {
      return err(makeError({ class: 'internal', code: 'data.query_failed', userMessage: 'Internal error.', operatorDetail: `exportTenant artifacts query failed: ${String((e as { message?: string })?.message ?? e)}`, retryable: false, cause: e }));
    }
  });
  if (artRes.status === 'error') return artRes as unknown as Result<ArtifactReference>;
  artifactRows = (artRes as { status: 'ok'; value: Record<string, unknown>[] }).value ?? [];

  // audit events
  let auditRows: Record<string, unknown>[] = [];
  const auditRes = await withTenant(pool, tenantIdStr, async (sql) => {
    try {
      const unsafe = (sql as unknown as { unsafe: (q: string, p: unknown[]) => Promise<Record<string, unknown>[]> }).unsafe;
      const rows = await unsafe('SELECT * FROM audit_events WHERE tenant_id=$1 ORDER BY occurred_at ASC', [tenantIdStr]);
      return ok(rows);
    } catch (e) {
      return err(makeError({ class: 'internal', code: 'data.query_failed', userMessage: 'Internal error.', operatorDetail: `exportTenant audit query failed: ${String((e as { message?: string })?.message ?? e)}`, retryable: false, cause: e }));
    }
  });
  if (auditRes.status === 'error') return auditRes as unknown as Result<ArtifactReference>;
  auditRows = (auditRes as { status: 'ok'; value: Record<string, unknown>[] }).value ?? [];

  // Scheduled durable work (RUN-15/RUN-16): what was about to happen to the tenant's
  // data is part of "everything the platform holds" (DAT-07). Exported even when
  // empty so the archive answers the question explicitly rather than by absence.
  let timerRows: Record<string, unknown>[] = [];
  let outboxRows: Record<string, unknown>[] = [];
  const schedRes = await withTenant(pool, tenantIdStr, async (sql) => {
    try {
      const unsafe = (sql as unknown as { unsafe: (q: string, p: unknown[]) => Promise<Record<string, unknown>[]> }).unsafe;
      const timers = await unsafe('SELECT * FROM durable_timers WHERE tenant_id=$1 ORDER BY due_at ASC', [tenantIdStr]);
      const outbox = await unsafe('SELECT * FROM durable_outbox WHERE tenant_id=$1 ORDER BY created_at ASC', [tenantIdStr]);
      return ok({ timers, outbox });
    } catch (e) {
      return err(makeError({ class: 'internal', code: 'data.query_failed', userMessage: 'Internal error.', operatorDetail: `exportTenant scheduled work query failed: ${String((e as { message?: string })?.message ?? e)}`, retryable: false, cause: e }));
    }
  });
  if (schedRes.status === 'error') return schedRes as unknown as Result<ArtifactReference>;
  if (schedRes.status === 'ok') {
    const v = (schedRes as { status: 'ok'; value: { timers: Record<string, unknown>[]; outbox: Record<string, unknown>[] } }).value;
    timerRows = v.timers ?? [];
    outboxRows = v.outbox ?? [];
  }

  // build zip via jszip@3.10.x new JSZip() with layout literals exactly export-<tenantId>/, manifest.json, entities/<entity>.jsonl, artifacts/<artifactId>.<ext>, audit/audit_events.jsonl, scheduled/durable_timers.jsonl, scheduled/durable_outbox.jsonl
  const zip = new JSZip();
  const baseFolder = `export-${tenantIdStr}/`;
  const entityCounts: Record<string, number> = {};
  const productIdsSet = new Set<string>();
  const retentionClasses: Record<string, string> = {};
  for (const ent of exportEntities) {
    const cnt = entityRows.get(ent.name)?.length ?? 0;
    entityCounts[ent.name] = cnt;
    if (ent.owning_product_id) productIdsSet.add(ent.owning_product_id);
    retentionClasses[ent.name] = ent.retention_class;
    // also ensure productIds from actual entityMap if missing owning_product_id
    const decl = entityMap.get(ent.name);
    if (decl) {
      productIdsSet.add(String(decl.owningProductId));
      retentionClasses[ent.name] = String(decl.retentionClass);
    }
  }
  // fallback for productIds if still empty, collect from entityMap inExport
  if (productIdsSet.size === 0) {
    for (const [, decl] of entityMap) if (decl.inExport) productIdsSet.add(String(decl.owningProductId));
  }
  const productIds = [...productIdsSet].sort();
  const artifactCount = artifactRows.length;
  const exportedAt = clock.now().toISOString();
  const manifest = {
    tenantId: tenantIdStr,
    exportedAt,
    productIds,
    entityCounts,
    artifactCount,
    retentionClasses,
    scheduledWork: { durableTimers: timerRows.length, durableOutbox: outboxRows.length },
  };

  // manifest.json
  zip.file(baseFolder + 'manifest.json', JSON.stringify(manifest, null, 2));

  // entities/<entity>.jsonl
  for (const [name, rows] of entityRows) {
    const jsonl = rows.map((r) => JSON.stringify(r)).join('\n') + (rows.length > 0 ? '\n' : '');
    zip.file(baseFolder + `entities/${name}.jsonl`, jsonl);
  }

  // artifacts/<artifactId>.<ext>
  for (const art of artifactRows) {
    const artifactId = String(art['artifact_id'] ?? art['artifactId'] ?? '');
    const contentType = String(art['content_type'] ?? art['contentType'] ?? 'application/octet-stream');
    const key = String(art['key'] ?? '');
    const ext = extFromContentType(contentType);
    let bytes: Uint8Array = new Uint8Array(0);
    try {
      const s3Res = (await s3.send(new GetObjectCommand({ Bucket: cfg.objectStore.bucket, Key: key }))) as unknown as { Body?: { transformToByteArray?: () => Promise<Uint8Array> } & Uint8Array };
      const bodyAny = s3Res.Body as unknown;
      if (bodyAny && typeof (bodyAny as { transformToByteArray?: unknown }).transformToByteArray === 'function') {
        bytes = await (bodyAny as { transformToByteArray: () => Promise<Uint8Array> }).transformToByteArray();
      } else if (bodyAny instanceof Uint8Array) {
        bytes = bodyAny as Uint8Array;
      } else if (bodyAny) {
        bytes = bodyAny as Uint8Array;
      }
    } catch {
      bytes = new Uint8Array(0);
    }
    zip.file(baseFolder + `artifacts/${artifactId}.${ext}`, bytes);
  }

  // audit/audit_events.jsonl
  const auditJsonl = auditRows.map((r) => JSON.stringify(r)).join('\n') + (auditRows.length > 0 ? '\n' : '');
  zip.file(baseFolder + 'audit/audit_events.jsonl', auditJsonl);

  // scheduled/durable_timers.jsonl + scheduled/durable_outbox.jsonl
  const timersJsonl = timerRows.map((r) => JSON.stringify(r)).join('\n') + (timerRows.length > 0 ? '\n' : '');
  zip.file(baseFolder + 'scheduled/durable_timers.jsonl', timersJsonl);
  const outboxJsonl = outboxRows.map((r) => JSON.stringify(r)).join('\n') + (outboxRows.length > 0 ? '\n' : '');
  zip.file(baseFolder + 'scheduled/durable_outbox.jsonl', outboxJsonl);

  const zipBytes = (await zip.generateAsync({ type:'uint8array', compression:'DEFLATE', compressionOptions:{level:9} })) as Uint8Array; // level:9 compression:'DEFLATE' type:'uint8array'
  const checksumSha256 = createHash('sha256').update(zipBytes).digest('hex');
  const artifactId = ids.next('art');
  const zipKey = `t/${tenantIdStr}/p/export/${artifactId}`;
  // S3 takes the checksum base64-encoded; the hex digest is stored in the row (F-04-01).
  const checksumSha256Base64 = Buffer.from(checksumSha256, 'hex').toString('base64');
  try {
    await s3.send(
      new PutObjectCommand({
        Bucket: cfg.objectStore.bucket,
        Key: zipKey,
        Body: zipBytes,
        ContentType: 'application/zip',
        ChecksumSHA256: checksumSha256Base64,
      }),
    );
  } catch (e) {
    return err(makeError({ class: 'upstream_unavailable', code: 'data.object_store_unavailable', userMessage: 'File service temporarily unavailable.', operatorDetail: `exportTenant PutObject failed: ${String((e as { message?: string })?.message ?? e)}`, retryable: true, cause: e }));
  }

  // insert artifacts row retentionClass contractual_7y maxSignedTtlSeconds 86400
  const createdAt = clock.now().toISOString();
  try {
    const unsafe = (pool as unknown as { unsafe: (q: string, p: unknown[]) => Promise<unknown> }).unsafe;
    await unsafe(
      'INSERT INTO artifacts(artifact_id, tenant_id, product_id, run_id, key, content_type, size_bytes, checksum_sha256, retention_class, max_signed_ttl_seconds, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
      [artifactId, tenantIdStr, 'export', null, zipKey, 'application/zip', zipBytes.length, checksumSha256, 'contractual_7y', 86400, createdAt],
    );
  } catch (e) {
    // try withTenant path if direct unsafe fails due to RLS? fallback
    const insRes = await withTenant(pool, tenantIdStr, async (sql) => {
      try {
        const unsafe2 = (sql as unknown as { unsafe: (q: string, p: unknown[]) => Promise<unknown> }).unsafe;
        await unsafe2(
          'INSERT INTO artifacts(artifact_id, tenant_id, product_id, run_id, key, content_type, size_bytes, checksum_sha256, retention_class, max_signed_ttl_seconds, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
          [artifactId, tenantIdStr, 'export', null, zipKey, 'application/zip', zipBytes.length, checksumSha256, 'contractual_7y', 86400, createdAt],
        );
        return ok(undefined);
      } catch (ee) {
        return err(makeError({ class: 'internal', code: 'data.query_failed', userMessage: 'Internal error.', operatorDetail: String((ee as { message?: string })?.message ?? ee), retryable: false, cause: ee }));
      }
    });
    if (insRes.status === 'error') return insRes as unknown as Result<ArtifactReference>;
  }

  const ref: ArtifactReference = {
    artifactId: artifactId as unknown as import('@fp/kernel').ArtifactId,
    tenantId: tenantId as TenantId,
    productId: 'export' as unknown as import('@fp/kernel').ProductId,
    key: zipKey,
    contentType: 'application/zip',
    sizeBytes: zipBytes.length,
    checksumSha256,
    retentionClass: 'contractual_7y',
    maxSignedTtlSeconds: 86400,
  };
  return ok(ref);
}
