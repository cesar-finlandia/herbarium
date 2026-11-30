import { ok, err, makeError } from '@fp/kernel';
import type { Result, Clock } from '@fp/kernel';
import type { PlatformStore } from '@fp/data';
import type { Observability } from '@fp/observability';
import type { WhatsAppProvider } from './provider.js';

export interface WhatsAppNumberHealth {
  numberId: string;
  qualityRating: 'green' | 'yellow' | 'red' | 'unknown';
  messagingLimitTier: string;
  throughputPerSecond: number;
  blocked: boolean;
  checkedAt: string;
}

export const WHATSAPP_HEALTH_POLL_SECONDS = 300;
export const WHATSAPP_MARKETING_THROTTLE_TTL_SECONDS = 3600;
export const WHATSAPP_DEGRADED_NUMBER_ALERT = 'whatsapp.number_degraded';

export async function pollNumberHealth(numberIds: string[], deps: { provider: WhatsAppProvider; store: PlatformStore; clock: Clock; obs: Observability }): Promise<Result<WhatsAppNumberHealth[]>> {
  const out: WhatsAppNumberHealth[] = [];
  for (const numberId of numberIds) {
    let health: WhatsAppNumberHealth | null = null;
    let lastErr: unknown = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await deps.provider.numberHealth(numberId);
        if (res.status === 'ok') { health = res.value; break; }
        if (res.status === 'error') lastErr = res.error;
        else lastErr = (res as unknown as { degraded: unknown }).degraded;
      } catch (e) { lastErr = e; }
      await deps.clock.sleep(1000);
    }
    if (!health) {
      return err(makeError({ class: 'upstream_unavailable', code: 'notify.health_unavailable', userMessage: 'Number health is stale; last known state applies.', operatorDetail: String(lastErr), retryable: true }));
    }
    const checkedAt = deps.clock.now().toISOString();
    const row: WhatsAppNumberHealth = { ...health, checkedAt };
    await deps.store.query('INSERT INTO whatsapp_number_health (number_id, quality_rating, messaging_limit_tier, throughput_per_second, blocked, checked_at) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (number_id) DO UPDATE SET quality_rating=$2, messaging_limit_tier=$3, throughput_per_second=$4, blocked=$5, checked_at=$6', [numberId, row.qualityRating, row.messagingLimitTier, row.throughputPerSecond, row.blocked, checkedAt]);
    if (row.qualityRating === 'red' || row.blocked) {
      try {
        (deps.obs.metrics as unknown as { counter(n: string, v: number, l: Record<string, string>): void }).counter('provider.failure' as never, 1, { provider: 'whatsapp', number_id: numberId } as never);
      } catch {}
    }
    out.push(row);
  }
  return ok(out);
}

export async function isMarketingThrottled(numberId: string, store: PlatformStore, clock: Clock): Promise<boolean> {
  const res = await store.query<Record<string, unknown>>('SELECT quality_rating, blocked, checked_at FROM whatsapp_number_health WHERE number_id=$1', [numberId]);
  if (res.status !== 'ok' || res.value.length === 0) return false;
  const row = res.value[0] as Record<string, unknown>;
  const degraded = String(row.quality_rating) === 'red' || row.blocked === true;
  if (!degraded) return false;
  const checkedAt = new Date(String(row.checked_at)).getTime();
  const ageSec = (clock.now().getTime() - checkedAt) / 1000;
  return ageSec < WHATSAPP_MARKETING_THROTTLE_TTL_SECONDS;
}
