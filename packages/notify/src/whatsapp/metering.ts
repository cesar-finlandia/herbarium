import type { TenantId, ProductId, CorrelationSet, IdGenerator, Clock, UsageFact } from '@fp/kernel';
import { asCapabilityId } from '@fp/kernel';
import type { Observability } from '@fp/observability';
import type { WhatsAppSendReceipt } from './provider.js';

export const WHATSAPP_COST_MICROS_PER_UNIT = 500;
export const WHATSAPP_AUTH_COST_MICROS_PER_UNIT = 300;

export function emitWhatsappUsage(input: { tenantId: TenantId; productId: ProductId; receipt: WhatsAppSendReceipt; correlation: CorrelationSet; ids: IdGenerator; clock: Clock; obs: Observability }): void {
  const cap = 'notify.whatsapp.send' as unknown as import('@fp/kernel').CapabilityId;
  void asCapabilityId;
  if (!cap) return;
  const fact: UsageFact = {
    factId: input.ids.next('usage'),
    tenantId: input.tenantId,
    productId: input.productId,
    capabilityId: cap,
    dimension: 'tool_call',
    quantity: input.receipt.billableUnits,
    unitCostMicros: input.receipt.costMicros,
    totalCostMicros: input.receipt.costMicros,
    occurredAt: input.clock.now().toISOString(),
    ...(input.correlation.runId !== undefined ? { runId: input.correlation.runId } : {}),
  };
  input.obs.recordUsage(fact);
}
