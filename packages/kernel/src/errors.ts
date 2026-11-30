import type { CorrelationSet } from './correlation.js';

export type ErrorClass =
  | 'validation'
  | 'authorization'
  | 'entitlement'
  | 'not_found'
  | 'conflict'
  | 'rate_limited'
  | 'budget_exhausted'
  | 'upstream_unavailable'
  | 'degraded'
  | 'internal';

export interface PlatformError {
  class: ErrorClass;
  code: string;
  userMessage: string;
  operatorDetail: string;
  retryable: boolean;
  cause?: unknown;
  correlation?: Partial<CorrelationSet>;
}

export const DEFAULT_RETRYABLE: Readonly<Record<ErrorClass, boolean>> = {
  validation: false,
  authorization: false,
  entitlement: false,
  not_found: false,
  conflict: false,
  rate_limited: true,
  budget_exhausted: false,
  upstream_unavailable: true,
  degraded: false,
  internal: true,
};

export const ERROR_CODE_REGEX = /^[a-z0-9_]+\.[a-z0-9_]+$/;

export function makeError(input: {
  class: ErrorClass;
  code: string;
  userMessage: string;
  operatorDetail: string;
  retryable?: boolean;
  cause?: unknown;
  correlation?: Partial<CorrelationSet>;
}): PlatformError {
  const retryable = input.retryable !== undefined ? input.retryable : DEFAULT_RETRYABLE[input.class];
  const codeValid = ERROR_CODE_REGEX.test(input.code);
  const operatorDetail = codeValid ? input.operatorDetail : `INVALID_CODE_SHAPE:${input.operatorDetail}`;
  const result: PlatformError = {
    class: input.class,
    code: input.code,
    userMessage: input.userMessage,
    operatorDetail,
    retryable,
  };
  if (input.cause !== undefined) {
    result.cause = input.cause;
  }
  if (input.correlation !== undefined) {
    result.correlation = input.correlation;
  }
  return result;
}
