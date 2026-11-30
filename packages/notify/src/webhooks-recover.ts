// @fp/notify webhooks-recover — the abandoned-delivery sweep (`NTF-03`, `RUN-15`).
//
// `attemptDelivery` retries by awaiting `clock.sleep(backoff)` and calling itself. Inside one
// live process that is correct and it is what the unit suite exercises. Across a restart it is
// not durable at all: the promise holding the backoff dies with the process, and the row is left
// `state='pending'` with every attempt recorded and nobody scheduled to make the next one. The
// delivery does not fail — it stops, quietly, forever. `NTF-03` promises retried and eventually
// dead-lettered delivery, and a customer waiting on a `run.completed` webhook is entitled to one
// of those two outcomes rather than silence.
//
// This sweep is the recovery path. It deliberately does **not** replace the in-process chain:
//
//   - the fast path stays exactly as it is, so the happy case still retries in milliseconds and
//     the existing tests keep describing real behaviour;
//   - the sweep only picks up deliveries that are demonstrably *orphaned* — `pending`, and
//     untouched for longer than the whole remaining retry schedule could account for — so a
//     delivery currently sleeping inside a healthy worker is never picked up twice.
//
// The staleness threshold is what makes those two statements compatible, and it is derived from
// the configured schedule rather than guessed, so changing the schedule cannot silently turn the
// sweep into a source of duplicate deliveries.

import { ok, err, makeError } from '@fp/kernel';
import type { Clock, IdGenerator, Result } from '@fp/kernel';
import type { PlatformStore } from '@fp/data';
import type { Observability } from '@fp/observability';
import { attemptDelivery, WEBHOOK_RETRY_SCHEDULE, WEBHOOK_TIMEOUT_MS } from './webhooks-deliver.js';

/** How often the worker looks for orphans. Cheap: one indexed query returning nothing, usually. */
export const WEBHOOK_RECOVERY_INTERVAL_MS = 60_000;
/** Never take more than this in one pass, so recovery cannot starve the rest of the worker. */
export const WEBHOOK_RECOVERY_BATCH = 25;

/**
 * How long a `pending` delivery must have been untouched before we call it abandoned.
 *
 * The longest single backoff in the schedule, plus the request timeout, plus a margin. Below
 * this a delivery could still legitimately be mid-sleep in a healthy process; above it, no live
 * worker can account for the silence.
 */
export function abandonedThresholdMs(schedule: readonly number[] = WEBHOOK_RETRY_SCHEDULE): number {
  const longest = schedule.reduce((max, ms) => (ms > max ? ms : max), 0);
  return longest + WEBHOOK_TIMEOUT_MS + 60_000;
}

export interface WebhookRecoveryOutcome {
  examined: number;
  resumed: number;
}

/**
 * Resume every abandoned delivery once.
 *
 * Safe to run on any number of workers: `attemptDelivery` writes the attempt row before it
 * returns, so a second worker arriving later sees a fresh `updated_at` and skips it. Deliveries
 * are signed and carry a `sequence_no`, so a receiver that does get a duplicate can collapse it
 * — which is the same at-least-once contract every other durable path in the platform offers.
 */
export async function sweepAbandonedWebhookDeliveries(deps: {
  clock: Clock;
  ids: IdGenerator;
  store: PlatformStore;
  obs: Observability;
  webhookRetrySchedule?: number[];
  deadLetterAfterAttempts?: number;
  batchSize?: number;
}): Promise<Result<WebhookRecoveryOutcome>> {
  const schedule = deps.webhookRetrySchedule ?? [...WEBHOOK_RETRY_SCHEDULE];
  const cutoff = new Date(deps.clock.now().getTime() - abandonedThresholdMs(schedule)).toISOString();
  const limit = deps.batchSize ?? WEBHOOK_RECOVERY_BATCH;

  let rows: Record<string, unknown>[];
  try {
    const res = await deps.store.query<Record<string, unknown>>(
      `SELECT delivery_id FROM webhook_deliveries WHERE state='pending' AND updated_at < $1 ORDER BY updated_at ASC LIMIT $2`,
      [cutoff, limit],
    );
    if (res.status === 'error') {
      return err(
        makeError({
          class: 'internal',
          code: 'notify.db_unavailable',
          userMessage: 'Temporary storage error.',
          operatorDetail: String(res.error.operatorDetail ?? res.error.code),
          retryable: true,
          cause: res.error,
        }),
      );
    }
    rows = res.value;
  } catch (e: unknown) {
    return err(
      makeError({
        class: 'internal',
        code: 'notify.db_unavailable',
        userMessage: 'Temporary storage error.',
        operatorDetail: String((e as Error)?.message ?? e),
        retryable: true,
        cause: e,
      }),
    );
  }

  let resumed = 0;
  for (const row of rows) {
    const deliveryId = String(row['delivery_id'] ?? row['deliveryId'] ?? '');
    if (deliveryId.length === 0) continue;
    try {
      await attemptDelivery(deliveryId, deps);
      resumed += 1;
      try {
        deps.obs.metrics.counter('notify.webhook_delivery_recovered', 1, { delivery_id: deliveryId });
      } catch {
        /* telemetry is never allowed to fail the recovery it is describing (`OBS-N1`) */
      }
    } catch {
      // A delivery that throws here stays `pending` and will be picked up on the next sweep.
      // Losing the whole batch because one endpoint is pathological is the failure this guards.
    }
  }

  return ok({ examined: rows.length, resumed });
}
