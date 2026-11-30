// @fp/chassis degraded — chassis <-> kernel conversion
import { degraded } from "@fp/kernel";
import type { Result, DegradedInfo } from "@fp/kernel";

interface ChassisDegraded {
  value: unknown;
  reason: string;
  source: 'cache' | 'secondary_provider' | 'replay' | 'synthetic' | 'partial' | 'canned';
  isPartial: boolean;
  detail?: string;
}

export function chassisToKernel<T>(c: ChassisDegraded): Result<T> {
  const info: DegradedInfo = {
    reason: c.reason,
    fallbackSource: c.source,
    partial: c.isPartial,
    ...(c.detail !== undefined ? { sourceDetail: c.detail } : {}),
  };
  return degraded(c.value as T, info);
}

export function kernelToChassis<T>(r: Result<T>): ChassisDegraded | null {
  if (r.status !== 'degraded') return null;
  return {
    value: r.value,
    reason: r.degraded.reason,
    source: r.degraded.fallbackSource,
    isPartial: r.degraded.partial,
    ...(r.degraded.sourceDetail !== undefined ? { detail: r.degraded.sourceDetail } : {}),
  };
}

export function isChassisDegraded(v: unknown): boolean {
  return typeof v === 'object' && v !== null && 'degraded' in (v as object) && (v as any).degraded !== undefined;
}
