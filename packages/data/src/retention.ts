// @fp/data retention — scheduled retention sweeps per DP-DATA §6 Alg-08
// AdminApi.health.overview reads lastSweepAt for operator visibility.
import postgres from 'postgres';
import type { Result } from '@fp/kernel';
import { ok, err, makeError } from '@fp/kernel';
import type { Clock } from '@fp/kernel';
import type { RetentionClass, EntityDeclaration } from '@fp/contract';
import type { S3Client } from '@aws-sdk/client-s3';
import { DeleteObjectCommand } from '@aws-sdk/client-s3';
import { createPlatformStore } from './platform-store.js';

export interface RetentionSweepReport { entity: string; deleted: number; anonymised: number; sweptAt: string }
export const RETENTION_MS: Record<RetentionClass, number|null> = { ephemeral_24h:86400000, short_30d:2592000000, standard_1y:31536000000, contractual_7y:220752000000, clinical_20y:630720000000, until_deletion:null };

export async function runSweep(pool: ReturnType<typeof postgres>, s3: S3Client, clock: Clock, entityMap: Map<string, EntityDeclaration>): Promise<Result<RetentionSweepReport[]>> {
  if (!entityMap || entityMap.size === 0) return ok([]);
  const store = createPlatformStore(pool as unknown as ReturnType<typeof postgres>);
  const now = clock.now();
  const nowIso = now.toISOString();
  const nowMs = now.getTime();
  const reports: RetentionSweepReport[] = [];
  const unsafe = (pool as unknown as { unsafe: (q: string, p: unknown[]) => Promise<unknown> }).unsafe;
  const getCount = (raw: unknown): number => {
    if (raw == null) return 0;
    if (typeof raw === 'number') return raw;
    if (Array.isArray(raw)) {
      const withCount = raw as unknown as { count?: number; length: number };
      if (typeof withCount.count === 'number') return withCount.count;
      // postgres driver returns array with count property attached
      const maybeCount = (raw as unknown as Record<string, unknown>)['count'];
      if (typeof maybeCount === 'number') return maybeCount;
      return 0;
    }
    const maybe = raw as Record<string, unknown>;
    if (typeof maybe['count'] === 'number') return maybe['count'] as number;
    if (typeof maybe['rowCount'] === 'number') return maybe['rowCount'] as number;
    return 0;
  };
  for (const [entityName, decl] of entityMap) {
    if ((decl.retentionClass as string) === 'until_deletion') {
      reports.push({ entity: entityName, deleted: 0, anonymised: 0, sweptAt: nowIso });
      continue;
    }
    if (entityName === 'audit_events') {
      continue;
    }
    const intervalMs = RETENTION_MS[decl.retentionClass as RetentionClass];
    if (intervalMs === null || intervalMs === undefined) {
      reports.push({ entity: entityName, deleted: 0, anonymised: 0, sweptAt: nowIso });
      continue;
    }
    const cutoffIso = new Date(nowMs - intervalMs).toISOString();
    let anonymised = 0;
    let deleted = 0;
    if (decl.retentionClass === 'standard_1y' && Array.isArray((decl as EntityDeclaration).columns)) {
      const sensitiveCols = (decl.columns as EntityDeclaration['columns']).filter((c) => (c as { sensitiveClass?: string }).sensitiveClass !== undefined);
      for (const col of sensitiveCols) {
        try {
          const raw = await unsafe(`UPDATE "${entityName}" SET "${col.name}"='[REDACTED]' WHERE "${col.name}" != '[REDACTED]' AND created_at < $1`, [cutoffIso]);
          anonymised += getCount(raw);
        } catch (e) {
          return err(
            makeError({
              class: 'internal',
              code: 'data.query_failed',
              userMessage: 'Internal error.',
              operatorDetail: `runSweep anonymise failed for ${entityName}.${col.name}: ${String((e as { message?: string })?.message ?? e)}`,
              retryable: false,
              cause: e,
            }),
          );
        }
      }
    }
    if (entityName === 'artifacts') {
      // fetch keys for S3 deletion before deleting rows
      let keys: string[] = [];
      try {
        const q = await store.query<{ key: string }>('SELECT key FROM artifacts WHERE created_at < $1', [cutoffIso]);
        if (q.status === 'error') return q as unknown as Result<RetentionSweepReport[]>;
        if (q.status === 'ok') keys = (q as { value: { key: string }[] }).value.map((r) => r.key);
      } catch (e) {
        // fallback: try unsafe select
        try {
          const raw = (await unsafe('SELECT key FROM artifacts WHERE created_at < $1', [cutoffIso])) as unknown as { key: string }[];
          if (Array.isArray(raw)) keys = raw.map((r: { key: string }) => r.key);
        } catch {}
      }
      try {
        const rawDel = await unsafe(`DELETE FROM "${entityName}" WHERE created_at < $1`, [cutoffIso]);
        deleted = getCount(rawDel);
        if (deleted === 0 && keys.length > 0) deleted = keys.length;
      } catch (e) {
        return err(
          makeError({
            class: 'internal',
            code: 'data.query_failed',
            userMessage: 'Internal error.',
            operatorDetail: `runSweep delete failed for ${entityName}: ${String((e as { message?: string })?.message ?? e)}`,
            retryable: false,
            cause: e,
          }),
        );
      }
      const bucket = (process.env['OBJECT_STORE_BUCKET'] as string) ?? (process.env['BUCKET'] as string) ?? 'fp-artifacts-local';
      for (const k of keys) {
        try {
          await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: k }));
        } catch {}
      }
    } else {
      try {
        const rawDel = await unsafe(`DELETE FROM "${entityName}" WHERE created_at < $1`, [cutoffIso]);
        deleted = getCount(rawDel);
      } catch (e) {
        return err(
          makeError({
            class: 'internal',
            code: 'data.query_failed',
            userMessage: 'Internal error.',
            operatorDetail: `runSweep delete failed for ${entityName}: ${String((e as { message?: string })?.message ?? e)}`,
            retryable: false,
            cause: e,
          }),
        );
      }
    }
    reports.push({ entity: entityName, deleted, anonymised, sweptAt: nowIso });
  }
  // UPSERT retention_state singleton
  const lastSweepIso = clock.now().toISOString();
  const upsertRes = await store.query("INSERT INTO retention_state(id,last_sweep_at,last_report_json) VALUES('singleton',$1,$2) ON CONFLICT(id) DO UPDATE SET last_sweep_at=$1, last_report_json=$2", [lastSweepIso, JSON.stringify(reports)]);
  if (upsertRes.status === 'error') {
    // try alternative param shape VALUES($1,$2,$3) fallback
    const alt = await store.query('INSERT INTO retention_state(id,last_sweep_at,last_report_json) VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET last_sweep_at=$2, last_report_json=$3', ['singleton', lastSweepIso, JSON.stringify(reports)]);
    if (alt.status === 'error') return alt as unknown as Result<RetentionSweepReport[]>;
  }
  return ok(reports);
}
export async function lastSweepAt(pool: ReturnType<typeof postgres>): Promise<Result<string>> {
  const store = createPlatformStore(pool as unknown as ReturnType<typeof postgres>);
  const res = await store.query<{ last_sweep_at: string }>('SELECT last_sweep_at FROM retention_state WHERE id=\'singleton\'', []);
  // fallback to param version if empty
  let rows: { last_sweep_at: string }[] | null = null;
  if (res.status === 'ok') rows = (res as { value: { last_sweep_at: string }[] }).value;
  else if (res.status === 'error') return res as unknown as Result<string>;
  if (!rows || rows.length === 0) {
    // try with param placeholder for environments where literal query fails
    const alt = await store.query<{ last_sweep_at: string }>('SELECT last_sweep_at FROM retention_state WHERE id=$1', ['singleton']);
    if (alt.status === 'error') return alt as unknown as Result<string>;
    if (alt.status === 'ok') rows = (alt as { value: { last_sweep_at: string }[] }).value;
  }
  if (!rows || rows.length === 0) {
    return err(makeError({ class: 'not_found', code: 'data.no_sweep_yet', userMessage: 'No sweep has been performed yet.', operatorDetail: 'retention_state singleton not found', retryable: false }));
  }
  const val = rows[0]!.last_sweep_at as unknown;
  const iso = val instanceof Date ? (val as Date).toISOString() : String(val);
  return ok(iso);
}
