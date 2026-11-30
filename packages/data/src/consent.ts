import { ok, err, makeError } from '@fp/kernel';
import type { Result, TenantId, Clock, ConsentResolver, ConsentRecord } from '@fp/kernel';
import type { PlatformStore } from './platform-store.js';

export function createConsentResolver(store: PlatformStore, clock: Clock): ConsentResolver {
  return {
    async isGranted(tenantId: TenantId, subjectRef: string, purpose: ConsentRecord['purpose']): Promise<boolean> {
      try {
        if (purpose === 'marketing') {
          const rows = await store.query<Record<string, unknown>>('SELECT granted, source FROM consent_records WHERE tenant_id=$1 AND subject_ref=$2 AND purpose=$3 LIMIT 1', [String(tenantId), subjectRef, purpose]);
          if (rows.status !== 'ok' || rows.value.length === 0) return false;
          const row = rows.value[0] as Record<string, unknown>;
          if (row.granted !== true) return false;
          if (String(row.source) === 'imported') return false;
          return true;
        }
        const res = await store.query('SELECT 1 FROM consent_records WHERE tenant_id=$1 AND subject_ref=$2 AND purpose=$3 AND granted=true LIMIT 1', [String(tenantId), subjectRef, purpose]);
        if (res.status !== 'ok') return false;
        return res.value.length > 0;
      } catch {
        return false;
      }
    },
    async revoke(tenantId: TenantId, subjectRef: string, purpose: ConsentRecord['purpose'], source: ConsentRecord['source']): Promise<Result<void>> {
      const nowIso = clock.now().toISOString();
      const res = await store.query('UPDATE consent_records SET granted=false, revoked_at=$4 WHERE tenant_id=$1 AND subject_ref=$2 AND purpose=$3', [String(tenantId), subjectRef, purpose, nowIso]);
      if (res.status === 'error') {
        return err(makeError({ class: 'internal', code: 'notify.db_unavailable', userMessage: 'Temporary storage error.', operatorDetail: String(res.error.operatorDetail ?? res.error.code), retryable: true, cause: res.error }));
      }
      try {
        await store.query('INSERT INTO audit_events(actor, action, target_kind, target_id, tenant_id, occurred_at) VALUES ($1,$2,$3,$4,$5,$6)', [source, 'consent.revoke', 'consent', String(tenantId) + ':' + subjectRef + ':' + purpose, String(tenantId), nowIso]);
      } catch {}
      void source;
      return ok(undefined);
    },
  };
}
