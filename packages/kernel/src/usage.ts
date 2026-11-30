// contract #13; declared here per D-BND-02; AIG owns emission, BIL owns ingestion
import type { TenantId, ProductId, CapabilityId, RunId, StepId } from './ids.js';

export type BuiltinUsageDimension = 'model_input_tokens' | 'model_output_tokens' | 'run' | 'tool_call' | 'storage_byte_day' | 'seat';
export type UsageDimension = BuiltinUsageDimension | `meter:${string}`;

export interface UsageFact {
  factId: string;
  tenantId: TenantId;
  productId: ProductId;
  capabilityId: CapabilityId;
  runId?: RunId;
  stepId?: StepId;
  dimension: UsageDimension;
  quantity: number;
  unitCostMicros: number;
  totalCostMicros: number;
  occurredAt: string;
  moduleId?: string;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
}

export function computeTotalCostMicros(quantity: number, unitCostMicros: number): number {
  return Math.round(quantity * unitCostMicros);
}
