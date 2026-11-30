// CorrelationSet is owned by @fp/kernel per D-BND-01; @fp/observability must not re-export or redeclare it — import from @fp/kernel
import type { TraceId, RunId, StepId, TenantId, ProductId, CapabilityId, PrincipalId } from './ids.js';

/**
 * @contract #30
 * CorrelationSet is owned by @fp/kernel per D-BND-01.
 * releaseVersion is KERNEL_VERSION value; never empty.
 */
export interface CorrelationSet {
  traceId: TraceId;
  runId?: RunId;
  stepId?: StepId;
  tenantId?: TenantId;
  productId?: ProductId;
  capabilityId?: CapabilityId;
  principalId?: PrincipalId;
  releaseVersion: string;
  moduleId?: string;
}
