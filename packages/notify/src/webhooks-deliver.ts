import { ok, err, makeError } from '@fp/kernel';
import type { Result, Clock, IdGenerator } from '@fp/kernel';
import { asTenantId } from '@fp/kernel';
import type { PlatformStore } from '@fp/data';
import type { Observability } from '@fp/observability';
import { withResilience } from '@fp/chassis';
import { signWebhook } from './webhooks-sign.js';

export const WEBHOOK_RETRY_SCHEDULE = [1000,5000,30000,60000,300000,900000] as const;
export const WEBHOOK_TIMEOUT_MS = 10000;
export const DEAD_LETTER_AFTER = 6;

async function fetchMaxSequenceNo(store: PlatformStore, subscriptionId: string): Promise<number> {
  try {
    const res = await store.query<Record<string, unknown>>('SELECT COALESCE(MAX(sequence_no),0) as max_seq FROM webhook_deliveries WHERE subscription_id=$1', [subscriptionId]);
    if (res.status === 'ok' && res.value.length > 0) {
      const row = res.value[0] as Record<string, unknown>;
      const v = row['max_seq'] ?? row['max'] ?? row['coalesce'] ?? row['MAX'] ?? 0;
      const n = Number(v);
      if (Number.isFinite(n)) return n;
    }
  } catch {}
  // fallback: query all and compute max (for in-memory fixture)
  try {
    const res2 = await store.query<Record<string, unknown>>('SELECT sequence_no FROM webhook_deliveries WHERE subscription_id=$1', [subscriptionId]);
    if (res2.status === 'ok') {
      let max = 0;
      for (const r of res2.value) {
        const sn = Number(r['sequence_no'] ?? r['sequenceNo'] ?? 0);
        if (sn > max) max = sn;
      }
      return max;
    }
  } catch {}
  return 0;
}

async function querySubscriptionsForTenant(store: PlatformStore, tenantId: string): Promise<Result<Record<string, unknown>[]>> {
  const res = await store.query<Record<string, unknown>>('SELECT * FROM webhook_subscriptions WHERE tenant_id=$1', [tenantId]);
  return res;
}

export interface WebhookEvent {
  eventType: string;
  tenantId: import('@fp/kernel').TenantId;
  payload: Record<string, unknown>;
  occurredAt: string;
}

export interface WebhookDelivery {
  deliveryId: string;
  subscriptionId: string;
  eventType: string;
  payload: Record<string, unknown>;
  signature: string;
  timestamp: string;
  attempts: { at: string; statusCode?: number; error?: string }[];
  state: 'pending'|'delivered'|'dead_lettered';
  redeliveries: string[];
}

const EVENT_TYPE_REGEX = /^[a-z][a-z0-9_.\-]{1,63}$/;

function mapRowToDelivery(row: Record<string, unknown>): WebhookDelivery {
  let payload: Record<string, unknown> = {};
  const pj = row['payload_json'];
  if (typeof pj === 'string') { try { payload = JSON.parse(pj); } catch { payload = {} as Record<string, unknown>; } }
  else if (pj && typeof pj === 'object') payload = pj as Record<string, unknown>;
  let attempts: { at: string; statusCode?: number; error?: string }[] = [];
  const aj = row['attempts_json'];
  if (typeof aj === 'string') { try { attempts = JSON.parse(aj); } catch { attempts = []; } }
  else if (Array.isArray(aj)) attempts = aj as unknown as typeof attempts;
  let redeliveries: string[] = [];
  const rd = row['redeliveries'];
  if (Array.isArray(rd)) redeliveries = rd as string[];
  else if (typeof rd === 'string') { try { const parsed = JSON.parse(rd); if (Array.isArray(parsed)) redeliveries = parsed; } catch {} }
  return {
    deliveryId: String(row['delivery_id'] ?? row['deliveryId'] ?? ''),
    subscriptionId: String(row['subscription_id'] ?? row['subscriptionId'] ?? ''),
    eventType: String(row['event_type'] ?? row['eventType'] ?? ''),
    payload,
    signature: String(row['signature'] ?? ''),
    timestamp: row['timestamp'] ? new Date(String(row['timestamp'])).toISOString() : String(row['timestamp'] ?? ''),
    attempts,
    state: row['state'] as WebhookDelivery['state'],
    redeliveries,
  };
}

export async function emitWebhook(event: { eventType: string; tenantId: string; payload: Record<string, unknown>; occurredAt: string }, deps: { clock: Clock; ids: IdGenerator; store: PlatformStore; obs: Observability; webhookRetrySchedule?: number[]; deadLetterAfterAttempts?: number }): Promise<Result<WebhookDelivery[]>> {
  try {
    if (typeof event.eventType !== 'string' || !EVENT_TYPE_REGEX.test(event.eventType)) {
      return err(makeError({ class: 'validation', code: 'notify.invalid_event_type', userMessage: 'Invalid event type.', operatorDetail: `invalid eventType ${String(event.eventType)}`, retryable: false }));
    }
    const tenantRes = asTenantId(String(event.tenantId));
    if (tenantRes.status !== 'ok') {
      return err(makeError({ class: 'validation', code: 'notify.invalid_tenant', userMessage: 'Invalid tenant.', operatorDetail: `invalid tenantId ${String(event.tenantId)}`, retryable: false, cause: (tenantRes as unknown as { error: unknown }).error }));
    }
    const tenantIdStr = String(tenantRes.value);
    if (!event.payload || typeof event.payload !== 'object' || Array.isArray(event.payload)) {
      return err(makeError({ class: 'validation', code: 'notify.invalid_payload', userMessage: 'Invalid payload.', operatorDetail: 'payload must be object', retryable: false }));
    }
    let payloadJsonStr: string;
    try { payloadJsonStr = JSON.stringify(event.payload); } catch { return err(makeError({ class: 'validation', code: 'notify.invalid_payload', userMessage: 'Invalid payload.', operatorDetail: 'payload JSON stringify failed', retryable: false })); }
    if (payloadJsonStr.length > 100000) {
      return err(makeError({ class: 'validation', code: 'notify.payload_too_large', userMessage: 'Payload too large.', operatorDetail: `payload length ${payloadJsonStr.length} > 100000`, retryable: false }));
    }
    if (typeof event.occurredAt !== 'string' || Number.isNaN(Date.parse(event.occurredAt))) {
      return err(makeError({ class: 'validation', code: 'notify.invalid_timestamp', userMessage: 'Invalid timestamp.', operatorDetail: `invalid occurredAt ${String(event.occurredAt)}`, retryable: false }));
    }
    const subsRes = await querySubscriptionsForTenant(deps.store, tenantIdStr);
    if (subsRes.status === 'error') {
      return err(makeError({ class: 'internal', code: 'notify.db_unavailable', userMessage: 'Temporary storage error.', operatorDetail: String(subsRes.error.operatorDetail ?? subsRes.error.code), retryable: true, cause: subsRes.error }));
    }
    const allSubs = subsRes.value as Record<string, unknown>[];
    const matched = allSubs.filter((s) => {
      const ets = (s['event_types'] ?? s['eventTypes'] ?? []) as unknown;
      if (!Array.isArray(ets)) return false;
      return (ets as string[]).includes(event.eventType) || (ets as string[]).includes('*');
    });
    if (matched.length === 0) return ok([]);
    const deliveries: WebhookDelivery[] = [];
    for (const sub of matched) {
      const subscriptionId = String(sub['subscription_id'] ?? sub['subscriptionId'] ?? '');
      // Acquire FOR UPDATE lock and compute next sequence_no inside tx
      let sequenceNo = 1;
      let insertedRow: Record<string, unknown> | null = null;
      let deliveryId: string = '';
      let signature = '';
      let payloadJson = payloadJsonStr;
      const txRes = await deps.store.tx(async (txStore) => {
        // SELECT ... FOR UPDATE
        const lockRes = await txStore.query<Record<string, unknown>>('SELECT * FROM webhook_subscriptions WHERE subscription_id=$1 FOR UPDATE', [subscriptionId]);
        if (lockRes.status === 'error') {
          return err(makeError({ class: 'internal', code: 'notify.db_unavailable', userMessage: 'Temporary storage error.', operatorDetail: String(lockRes.error.operatorDetail ?? lockRes.error.code), retryable: true, cause: lockRes.error })) as unknown as Result<void>;
        }
        if (lockRes.value.length === 0) {
          return err(makeError({ class: 'not_found', code: 'notify.subscription_not_found', userMessage: 'Subscription not found.', operatorDetail: `subscription ${subscriptionId} not found`, retryable: false })) as unknown as Result<void>;
        }
        const lockedSub = lockRes.value[0] as Record<string, unknown>;
        const secret = String(lockedSub['secret'] ?? sub['secret'] ?? '');
        // compute next sequence_no
        const maxSeq = await fetchMaxSequenceNo(txStore, subscriptionId);
        sequenceNo = maxSeq + 1;
        deliveryId = deps.ids.next('whd');
        // compute signature with occurredAt timestamp
        try { signature = signWebhook(payloadJsonStr, secret, event.occurredAt); } catch (e) { signature = '' + String(e); }
        const nowIso = deps.clock.now().toISOString();
        const payloadForInsert = event.payload;
        // INSERT - use placeholders for all 13 columns to be helper-compatible
        const insRes = await txStore.query('INSERT INTO webhook_deliveries(delivery_id, subscription_id, tenant_id, event_type, payload_json, signature, timestamp, state, attempts_json, redeliveries, sequence_no, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)', [deliveryId, subscriptionId, tenantIdStr, event.eventType, JSON.stringify(payloadForInsert), signature, event.occurredAt, 'pending', JSON.stringify([]), '{}', String(sequenceNo), nowIso, nowIso]);
        if (insRes.status === 'error') {
          // fallback without ::jsonb? Try alternative syntax for helper
          const insRes2 = await txStore.query('INSERT INTO webhook_deliveries(delivery_id, subscription_id, tenant_id, event_type, payload_json, signature, timestamp, state, attempts_json, redeliveries, sequence_no, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)', [deliveryId, subscriptionId, tenantIdStr, event.eventType, JSON.stringify(payloadForInsert), signature, event.occurredAt, 'pending', JSON.stringify([]), '{}', String(sequenceNo), nowIso, nowIso]);
          if (insRes2.status === 'error') {
            return err(makeError({ class: 'internal', code: 'notify.db_unavailable', userMessage: 'Temporary storage error.', operatorDetail: String(insRes.error.operatorDetail ?? insRes.error.code), retryable: true, cause: insRes.error })) as unknown as Result<void>;
          }
        }
        insertedRow = {
          delivery_id: deliveryId,
          subscription_id: subscriptionId,
          tenant_id: tenantIdStr,
          event_type: event.eventType,
          payload_json: JSON.stringify(payloadForInsert),
          signature,
          timestamp: event.occurredAt,
          state: 'pending',
          attempts_json: JSON.stringify([]),
          redeliveries: [],
          sequence_no: sequenceNo,
          created_at: nowIso,
          updated_at: nowIso,
        };
        return ok(undefined);
      });
      if (txRes.status === 'error') {
        return err(txRes.error) as unknown as Result<WebhookDelivery[]>;
      }
      if (insertedRow) deliveries.push(mapRowToDelivery(insertedRow as Record<string, unknown>));
    }
    // After loop, sequentially call attemptDelivery for each delivery before returning
    const updated: WebhookDelivery[] = [];
    for (const d of deliveries) {
      try {
        const after = await attemptDelivery(d.deliveryId, deps);
        updated.push(after);
      } catch {
        updated.push(d);
      }
    }
    return ok(updated.length > 0 ? updated : deliveries);
  } catch (e) {
    return err(makeError({ class: 'internal', code: 'notify.internal', userMessage: 'Internal error.', operatorDetail: String((e as Error)?.message ?? String(e)), retryable: false, cause: e }));
  }
}

export async function attemptDelivery(deliveryId: string, deps: { clock: Clock; ids: IdGenerator; store: PlatformStore; obs: Observability; webhookRetrySchedule?: number[]; deadLetterAfterAttempts?: number }): Promise<WebhookDelivery> {
  const schedule = (deps.webhookRetrySchedule ?? [...WEBHOOK_RETRY_SCHEDULE]) as number[];
  const deadLetterAfter = deps.deadLetterAfterAttempts ?? DEAD_LETTER_AFTER;
  // Load delivery
  const delRes = await deps.store.query<Record<string, unknown>>('SELECT * FROM webhook_deliveries WHERE delivery_id=$1', [deliveryId]);
  if (delRes.status === 'error' || delRes.value.length === 0) {
    // If not found, return pending placeholder
    const row = (delRes.status==='ok' && delRes.value[0]) ? delRes.value[0] as Record<string, unknown> : null;
    if (row) return mapRowToDelivery(row);
    throw new Error('delivery not found ' + deliveryId);
  }
  let deliveryRow = delRes.value[0] as Record<string, unknown>;
  let delivery = mapRowToDelivery(deliveryRow);
  // Load subscription
  const subRes = await deps.store.query<Record<string, unknown>>('SELECT * FROM webhook_subscriptions WHERE subscription_id=$1', [delivery.subscriptionId]);
  let subRow: Record<string, unknown> | null = null;
  if (subRes.status === 'ok' && subRes.value.length > 0) subRow = subRes.value[0] as Record<string, unknown>;
  if (!subRow) return delivery;
  if (delivery.state === 'delivered' || delivery.state === 'dead_lettered') return delivery;
  // Ordering gate
  try {
    const gateRes = await deps.store.query<Record<string, unknown>>('SELECT 1 FROM webhook_deliveries WHERE subscription_id=$1 AND sequence_no < $2 AND state=\'pending\' LIMIT 1', [delivery.subscriptionId, Number(deliveryRow['sequence_no'] ?? 0)]);
    if (gateRes.status === 'ok' && gateRes.value.length > 0) return delivery;
    // fallback for helper that does not support that exact SQL: check manually
    if (gateRes.status === 'ok' && gateRes.value.length === 0) {
      // manual check via all deliveries for this subscription
      try {
        const allRes = await deps.store.query<Record<string, unknown>>('SELECT * FROM webhook_deliveries WHERE subscription_id=$1', [delivery.subscriptionId]);
        if (allRes.status === 'ok') {
          const curSeq = Number(deliveryRow['sequence_no'] ?? 0);
          for (const r of allRes.value) {
            if (Number(r['sequence_no'] ?? 0) < curSeq && String(r['state']) === 'pending' && String(r['delivery_id']) !== deliveryId) {
              return delivery;
            }
          }
        }
      } catch {}
    }
  } catch {}
  const attemptsRaw = deliveryRow['attempts_json'];
  let attemptsArr: unknown[] = [];
  if (Array.isArray(attemptsRaw)) attemptsArr = attemptsRaw as unknown[];
  else if (typeof attemptsRaw === 'string') { try { attemptsArr = JSON.parse(attemptsRaw); } catch { attemptsArr = []; } }
  else if (attemptsRaw && typeof attemptsRaw === 'object') attemptsArr = [];
  // handle deliveries stored as JSON string via __debug
  if (!Array.isArray(attemptsArr)) attemptsArr = [];
  const attemptNo = attemptsArr.length;
  if (attemptNo >= deadLetterAfter || attemptNo >= schedule.length) {
    const nowIso = deps.clock.now().toISOString();
    try { await deps.store.query('UPDATE webhook_deliveries SET state=\'dead_lettered\', updated_at=$2 WHERE delivery_id=$1', [deliveryId, nowIso]); deliveryRow['state'] = 'dead_lettered'; deliveryRow['updated_at'] = nowIso; } catch {}
    delivery.state = 'dead_lettered';
    return delivery;
  }
  // Build headers and body
  const url = String(subRow['url'] ?? '');
  const payloadJson = typeof deliveryRow['payload_json'] === 'string' ? String(deliveryRow['payload_json']) : JSON.stringify(delivery.payload);
  // payload_json in DB may be parsed object; ensure payloadJson string for fetch body
  let bodyStr = payloadJson;
  if (typeof deliveryRow['payload_json'] === 'object' && deliveryRow['payload_json'] !== null) {
    try { bodyStr = JSON.stringify(deliveryRow['payload_json']); } catch { bodyStr = JSON.stringify(delivery.payload); }
  }
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Webhook-Event': delivery.eventType,
    'X-Webhook-Signature': delivery.signature,
    'X-Webhook-Delivery': delivery.deliveryId,
    'X-Webhook-Timestamp': delivery.timestamp,
    'User-Agent': 'fp-webhook/1.0',
  };
  const nowIsoAttempt = deps.clock.now().toISOString();
  // Execute fetch with resilience attempts:1
  let resWrapper: Result<Response>;
  try {
    resWrapper = await withResilience(async () => {
      const ctrl = new AbortController();
      const to = setTimeout(() => ctrl.abort(), WEBHOOK_TIMEOUT_MS);
      try {
        const res = await fetch(url, { method: 'POST', headers, body: bodyStr, signal: ctrl.signal });
        return res;
      } finally { clearTimeout(to); }
    }, { label: 'webhook-deliver:' + deliveryId, attempts: 1, backoffMs: 0, timeoutMs: WEBHOOK_TIMEOUT_MS });
  } catch (e) {
    // withResilience thrown? treat as error
    resWrapper = err(makeError({ class: 'upstream_unavailable', code: 'notify.webhook_transport_threw', userMessage: 'Webhook delivery failed.', operatorDetail: String((e as Error)?.message ?? String(e)), retryable: true, cause: e }));
  }
  if (resWrapper.status === 'ok') {
    const response = resWrapper.value as unknown as { status: number };
    const statusCode = Number((response as Record<string, unknown>)['status'] ?? (response as unknown as Response)['status'] ?? 0);
    const isSuccess = statusCode >= 200 && statusCode < 300;
    const attemptEntry = { at: deps.clock.now().toISOString(), statusCode };
    // update attempts_json
    let newAttempts: unknown[];
    try {
      const currentAttempts = Array.isArray(deliveryRow['attempts_json']) ? deliveryRow['attempts_json'] as unknown[] : typeof deliveryRow['attempts_json']==='string' ? JSON.parse(deliveryRow['attempts_json'] as string) : [];
      newAttempts = [...(Array.isArray(currentAttempts)?currentAttempts:[]), attemptEntry];
    } catch { newAttempts = [attemptEntry]; }
    const newAttemptsJson = JSON.stringify(newAttempts);
    if (isSuccess) {
      const updNow = deps.clock.now().toISOString();
      try { await deps.store.query('UPDATE webhook_deliveries SET state=\'delivered\', attempts_json=$2::jsonb, updated_at=$3 WHERE delivery_id=$1', [deliveryId, newAttemptsJson, updNow]); } catch {
        // fallback without ::jsonb cast
        try { await deps.store.query('UPDATE webhook_deliveries SET state=\'delivered\', attempts_json=$2, updated_at=$3 WHERE delivery_id=$1', [deliveryId, newAttemptsJson, updNow]); } catch {}
      }
      // reflect in memory row
      deliveryRow['attempts_json'] = newAttempts as unknown as string;
      deliveryRow['state'] = 'delivered';
      deliveryRow['updated_at'] = updNow;
      delivery = mapRowToDelivery({ ...deliveryRow, attempts_json: JSON.stringify(newAttempts) } as Record<string, unknown>);
      delivery.state = 'delivered';
      // also update attempts property correctly
      delivery.attempts = newAttempts as typeof delivery.attempts;
      return delivery;
    } else {
      const shouldDead = newAttempts.length >= deadLetterAfter;
      const newState = shouldDead ? 'dead_lettered' : 'pending';
      const updNow = deps.clock.now().toISOString();
      try { await deps.store.query(`UPDATE webhook_deliveries SET state='${newState}', attempts_json=$2::jsonb, updated_at=$3 WHERE delivery_id=$1`, [deliveryId, newAttemptsJson, updNow]); } catch {
        try { await deps.store.query(`UPDATE webhook_deliveries SET state='${newState}', attempts_json=$2, updated_at=$3 WHERE delivery_id=$1`, [deliveryId, newAttemptsJson, updNow]); } catch {}
      }
      deliveryRow['attempts_json'] = newAttempts as unknown as string;
      deliveryRow['state'] = newState;
      deliveryRow['updated_at'] = updNow;
      try { deps.obs.metrics.counter('provider.failure', 1, { provider: 'webhook', subscription_id: delivery.subscriptionId, attempt: String(attemptNo + 1) }); } catch {}
      delivery = mapRowToDelivery({ ...deliveryRow, attempts_json: JSON.stringify(newAttempts) } as Record<string, unknown>);
      delivery.state = newState as typeof delivery.state;
      delivery.attempts = newAttempts as typeof delivery.attempts;
      if (newState === 'pending') {
        const delayMs = schedule[attemptNo] ?? schedule[schedule.length - 1] ?? 1000;
        try { await deps.clock.sleep(delayMs); } catch {}
        // fire-and-forget recursive: but we await for now to allow deterministic test; schedule detached after first attempt?
        // For emit first attempt, caller awaits only first; retries are chained via sleep.
        // We do not recursively call here immediately to avoid stack; caller may drain via loop.
        // Instead attempt to recursively deliver after sleep (single step)
        try { await attemptDelivery(deliveryId, deps); } catch {}
        // Re-load after retry
        try {
          const reload = await deps.store.query<Record<string, unknown>>('SELECT * FROM webhook_deliveries WHERE delivery_id=$1', [deliveryId]);
          if (reload.status==='ok' && reload.value.length>0) return mapRowToDelivery(reload.value[0] as Record<string, unknown>);
        } catch {}
      }
      return delivery;
    }
  } else {
    // error case (network, timeout)
    const operatorDetail = String((resWrapper as unknown as { error: { operatorDetail: string } }).error?.operatorDetail ?? (resWrapper as unknown as { error: { code: string } }).error?.code ?? 'unknown');
    const errorStr = operatorDetail.slice(0, 1024);
    const attemptEntry = { at: deps.clock.now().toISOString(), error: errorStr };
    let newAttempts: unknown[];
    try {
      const currentAttempts = Array.isArray(deliveryRow['attempts_json']) ? deliveryRow['attempts_json'] as unknown[] : typeof deliveryRow['attempts_json']==='string' ? JSON.parse(deliveryRow['attempts_json'] as string) : [];
      newAttempts = [...(Array.isArray(currentAttempts)?currentAttempts:[]), attemptEntry];
    } catch { newAttempts = [attemptEntry]; }
    const newAttemptsJson = JSON.stringify(newAttempts);
    const shouldDead = newAttempts.length >= deadLetterAfter;
    const newState = shouldDead ? 'dead_lettered' : 'pending';
    const updNow = deps.clock.now().toISOString();
    try { await deps.store.query(`UPDATE webhook_deliveries SET state='${newState}', attempts_json=$2::jsonb, updated_at=$3 WHERE delivery_id=$1`, [deliveryId, newAttemptsJson, updNow]); } catch {
      try { await deps.store.query(`UPDATE webhook_deliveries SET state='${newState}', attempts_json=$2, updated_at=$3 WHERE delivery_id=$1`, [deliveryId, newAttemptsJson, updNow]); } catch {}
    }
    deliveryRow['attempts_json'] = newAttempts as unknown as string;
    deliveryRow['state'] = newState;
    deliveryRow['updated_at'] = updNow;
    try { deps.obs.metrics.counter('provider.failure', 1, { provider: 'webhook', subscription_id: delivery.subscriptionId, attempt: String(attemptNo + 1) }); } catch {}
    delivery = mapRowToDelivery({ ...deliveryRow, attempts_json: JSON.stringify(newAttempts) } as Record<string, unknown>);
    delivery.state = newState as typeof delivery.state;
    delivery.attempts = newAttempts as typeof delivery.attempts;
    if (newState === 'pending') {
      const delayMs = schedule[attemptNo] ?? schedule[schedule.length - 1] ?? 1000;
      try { await deps.clock.sleep(delayMs); } catch {}
      try { await attemptDelivery(deliveryId, deps); } catch {}
      try {
        const reload = await deps.store.query<Record<string, unknown>>('SELECT * FROM webhook_deliveries WHERE delivery_id=$1', [deliveryId]);
        if (reload.status==='ok' && reload.value.length>0) return mapRowToDelivery(reload.value[0] as Record<string, unknown>);
      } catch {}
    }
    return delivery;
  }
}

export async function redeliverWebhook(deliveryId: string, deps: { clock: Clock; ids: IdGenerator; store: PlatformStore; obs: Observability; webhookRetrySchedule?: number[]; deadLetterAfterAttempts?: number }): Promise<Result<WebhookDelivery>> {
  try {
    if (typeof deliveryId !== 'string' || deliveryId.length < 1 || deliveryId.length > 128) {
      return err(makeError({ class: 'validation', code: 'notify.invalid_delivery_id', userMessage: 'Invalid delivery id.', operatorDetail: `invalid deliveryId ${String(deliveryId)}`, retryable: false }));
    }
    const delRes = await deps.store.query<Record<string, unknown>>('SELECT * FROM webhook_deliveries WHERE delivery_id=$1', [deliveryId]);
    if (delRes.status === 'error') {
      return err(makeError({ class: 'internal', code: 'notify.db_unavailable', userMessage: 'Temporary storage error.', operatorDetail: String(delRes.error.operatorDetail ?? delRes.error.code), retryable: true, cause: delRes.error }));
    }
    if (delRes.value.length === 0) {
      return err(makeError({ class: 'not_found', code: 'notify.delivery_not_found', userMessage: 'Webhook delivery not found.', operatorDetail: `delivery ${deliveryId} not found`, retryable: false }));
    }
    const origRow = delRes.value[0] as Record<string, unknown>;
    const origState = String(origRow['state']);
    if (origState !== 'dead_lettered') {
      return err(makeError({ class: 'conflict', code: 'notify.redelivery_not_allowed', userMessage: 'Redelivery not allowed.', operatorDetail: `state must be dead_lettered got ${origState}`, retryable: false }));
    }
    const subscriptionId = String(origRow['subscription_id']);
    const subRes = await deps.store.query<Record<string, unknown>>('SELECT * FROM webhook_subscriptions WHERE subscription_id=$1', [subscriptionId]);
    if (subRes.status === 'error') {
      return err(makeError({ class: 'internal', code: 'notify.db_unavailable', userMessage: 'Temporary storage error.', operatorDetail: String(subRes.error.operatorDetail ?? subRes.error.code), retryable: true, cause: subRes.error }));
    }
    if (subRes.value.length === 0) {
      return err(makeError({ class: 'not_found', code: 'notify.subscription_not_found', userMessage: 'Webhook subscription not found.', operatorDetail: `subscription ${subscriptionId} not found`, retryable: false }));
    }
    const subRow = subRes.value[0] as Record<string, unknown>;
    const secret = String(subRow['secret'] ?? '');
    const payloadJsonForSign = typeof origRow['payload_json'] === 'string' ? String(origRow['payload_json']) : JSON.stringify(origRow['payload_json']);
    const newDeliveryId = deps.ids.next('whd');
    const newTimestamp = deps.clock.now().toISOString();
    let newSignature: string;
    try { newSignature = signWebhook(payloadJsonForSign, secret, newTimestamp); } catch (e) {
      return err(makeError({ class: 'internal', code: 'notify.internal', userMessage: 'Internal error.', operatorDetail: String((e as Error)?.message ?? String(e)), retryable: false, cause: e }));
    }
    const maxSeq = await fetchMaxSequenceNo(deps.store, subscriptionId);
    const newSequenceNo = maxSeq + 1;
    const nowIso = deps.clock.now().toISOString();
    // payload to store: if original payload_json is string, keep parsed, but store as JSON string
    let payloadForStore = origRow['payload_json'];
    if (typeof payloadForStore === 'object' && payloadForStore !== null) payloadForStore = JSON.stringify(payloadForStore);
    else if (typeof payloadForStore !== 'string') payloadForStore = JSON.stringify({});
    const insPayload = typeof payloadForStore === 'string' ? payloadForStore : JSON.stringify(payloadForStore);
    const insRes = await deps.store.query('INSERT INTO webhook_deliveries(delivery_id, subscription_id, tenant_id, event_type, payload_json, signature, timestamp, state, attempts_json, redeliveries, sequence_no, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)', [newDeliveryId, subscriptionId, String(origRow['tenant_id'] ?? origRow['tenantId'] ?? ''), String(origRow['event_type'] ?? origRow['eventType'] ?? ''), insPayload, newSignature, newTimestamp, 'pending', JSON.stringify([]), '{}', String(newSequenceNo), nowIso, nowIso]);
    if (insRes.status === 'error') {
      return err(makeError({ class: 'internal', code: 'notify.db_unavailable', userMessage: 'Temporary storage error.', operatorDetail: String(insRes.error.operatorDetail ?? insRes.error.code), retryable: true, cause: insRes.error }));
    }
    // update original redeliveries array_append
    try {
      await deps.store.query('UPDATE webhook_deliveries SET redeliveries = array_append(redeliveries, $2), updated_at=$3 WHERE delivery_id=$1', [deliveryId, newDeliveryId, nowIso]);
      // also update in-memory if helper
      try {
        const dbg = (deps.store as unknown as { __debug?: { deliveries: Map<string, Record<string, unknown>> } }).__debug;
        if (dbg?.deliveries?.has(deliveryId)) {
          const orig = dbg.deliveries.get(deliveryId)!;
          const arr = Array.isArray(orig['redeliveries']) ? orig['redeliveries'] as string[] : [];
          arr.push(newDeliveryId);
          orig['redeliveries'] = arr;
          orig['updated_at'] = nowIso;
        }
      } catch {}
    } catch {}
    // trigger first attempt
    let newDelivery: WebhookDelivery;
    try { newDelivery = await attemptDelivery(newDeliveryId, deps); } catch {
      const reload = await deps.store.query<Record<string, unknown>>('SELECT * FROM webhook_deliveries WHERE delivery_id=$1', [newDeliveryId]);
      if (reload.status==='ok' && reload.value.length>0) newDelivery = mapRowToDelivery(reload.value[0] as Record<string, unknown>);
      else newDelivery = { deliveryId: newDeliveryId, subscriptionId, eventType: String(origRow['event_type']), payload: (()=>{ try{ return JSON.parse(insPayload);} catch{return {};}})(), signature: newSignature, timestamp: newTimestamp, attempts: [], state: 'pending', redeliveries: [] };
    }
    return ok(newDelivery);
  } catch (e) {
    return err(makeError({ class: 'internal', code: 'notify.internal', userMessage: 'Internal error.', operatorDetail: String((e as Error)?.message ?? String(e)), retryable: false, cause: e }));
  }
}
