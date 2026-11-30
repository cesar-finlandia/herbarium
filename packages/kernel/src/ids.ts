// @fp/kernel ids — branded identifiers per KER-01
import { makeError } from './errors.js';
import { ok, err } from './result.js';
import type { Result } from './result.js';

export type Brand<T, B extends string> = T & { readonly __brand: B };
export type TenantId = Brand<string, 'TenantId'>;
export type PrincipalId = Brand<string, 'PrincipalId'>;
export type ProductId = Brand<string, 'ProductId'>;
export type CapabilityId = Brand<string, 'CapabilityId'>;
export type RunId = Brand<string, 'RunId'>;
export type StepId = Brand<string, 'StepId'>;
export type TraceId = Brand<string, 'TraceId'>;
export type ClientId = Brand<string, 'ClientId'>;
export type EngagementId = Brand<string, 'EngagementId'>;
export type SubscriptionId = Brand<string, 'SubscriptionId'>;
export type VisitorSessionId = Brand<string, 'VisitorSessionId'>;
export type RequestId = Brand<string, 'RequestId'>;
export type ArtifactId = Brand<string, 'ArtifactId'>;

// length 3..64, lowercase alnum start
const ID_REGEX = /^[a-z0-9][a-z0-9_-]{2,63}$/;
export const KERNEL_BRAND_REGEX_SOURCE = ID_REGEX.source;

export function asTenantId(value: string): Result<TenantId> {
  if (typeof value !== 'string') {
    return err(makeError({ class: 'validation', code: 'kernel.invalid_id', userMessage: 'Invalid identifier format.', operatorDetail: 'asTenantId: expected string, got ' + typeof value, retryable: false }));
  }
  if (!ID_REGEX.test(value)) {
    return err(makeError({ class: 'validation', code: 'kernel.invalid_id', userMessage: 'Invalid identifier format.', operatorDetail: "asTenantId: value '" + value + "' failed regex /^[a-z0-9][a-z0-9_-]{2,63}$/", retryable: false }));
  }
  return ok(value as TenantId);
}

export function asPrincipalId(value: string): Result<PrincipalId> {
  if (typeof value !== 'string') {
    return err(makeError({ class: 'validation', code: 'kernel.invalid_id', userMessage: 'Invalid identifier format.', operatorDetail: 'asPrincipalId: expected string, got ' + typeof value, retryable: false }));
  }
  if (!ID_REGEX.test(value)) {
    return err(makeError({ class: 'validation', code: 'kernel.invalid_id', userMessage: 'Invalid identifier format.', operatorDetail: "asPrincipalId: value '" + value + "' failed regex /^[a-z0-9][a-z0-9_-]{2,63}$/", retryable: false }));
  }
  return ok(value as PrincipalId);
}

export function asProductId(value: string): Result<ProductId> {
  if (typeof value !== 'string') {
    return err(makeError({ class: 'validation', code: 'kernel.invalid_id', userMessage: 'Invalid identifier format.', operatorDetail: 'asProductId: expected string, got ' + typeof value, retryable: false }));
  }
  if (!ID_REGEX.test(value)) {
    return err(makeError({ class: 'validation', code: 'kernel.invalid_id', userMessage: 'Invalid identifier format.', operatorDetail: "asProductId: value '" + value + "' failed regex /^[a-z0-9][a-z0-9_-]{2,63}$/", retryable: false }));
  }
  return ok(value as ProductId);
}

export function asCapabilityId(value: string): Result<CapabilityId> {
  if (typeof value !== 'string') {
    return err(makeError({ class: 'validation', code: 'kernel.invalid_id', userMessage: 'Invalid identifier format.', operatorDetail: 'asCapabilityId: expected string, got ' + typeof value, retryable: false }));
  }
  if (!ID_REGEX.test(value)) {
    return err(makeError({ class: 'validation', code: 'kernel.invalid_id', userMessage: 'Invalid identifier format.', operatorDetail: "asCapabilityId: value '" + value + "' failed regex /^[a-z0-9][a-z0-9_-]{2,63}$/", retryable: false }));
  }
  return ok(value as CapabilityId);
}

export function asRunId(value: string): Result<RunId> {
  if (typeof value !== 'string') {
    return err(makeError({ class: 'validation', code: 'kernel.invalid_id', userMessage: 'Invalid identifier format.', operatorDetail: 'asRunId: expected string, got ' + typeof value, retryable: false }));
  }
  if (!ID_REGEX.test(value)) {
    return err(makeError({ class: 'validation', code: 'kernel.invalid_id', userMessage: 'Invalid identifier format.', operatorDetail: "asRunId: value '" + value + "' failed regex /^[a-z0-9][a-z0-9_-]{2,63}$/", retryable: false }));
  }
  return ok(value as RunId);
}

export function asStepId(value: string): Result<StepId> {
  if (typeof value !== 'string') {
    return err(makeError({ class: 'validation', code: 'kernel.invalid_id', userMessage: 'Invalid identifier format.', operatorDetail: 'asStepId: expected string, got ' + typeof value, retryable: false }));
  }
  if (!ID_REGEX.test(value)) {
    return err(makeError({ class: 'validation', code: 'kernel.invalid_id', userMessage: 'Invalid identifier format.', operatorDetail: "asStepId: value '" + value + "' failed regex /^[a-z0-9][a-z0-9_-]{2,63}$/", retryable: false }));
  }
  return ok(value as StepId);
}

export function asTraceId(value: string): Result<TraceId> {
  if (typeof value !== 'string') {
    return err(makeError({ class: 'validation', code: 'kernel.invalid_id', userMessage: 'Invalid identifier format.', operatorDetail: 'asTraceId: expected string, got ' + typeof value, retryable: false }));
  }
  if (!ID_REGEX.test(value)) {
    return err(makeError({ class: 'validation', code: 'kernel.invalid_id', userMessage: 'Invalid identifier format.', operatorDetail: "asTraceId: value '" + value + "' failed regex /^[a-z0-9][a-z0-9_-]{2,63}$/", retryable: false }));
  }
  return ok(value as TraceId);
}

export function asClientId(value: string): Result<ClientId> {
  if (typeof value !== 'string') {
    return err(makeError({ class: 'validation', code: 'kernel.invalid_id', userMessage: 'Invalid identifier format.', operatorDetail: 'asClientId: expected string, got ' + typeof value, retryable: false }));
  }
  if (!ID_REGEX.test(value)) {
    return err(makeError({ class: 'validation', code: 'kernel.invalid_id', userMessage: 'Invalid identifier format.', operatorDetail: "asClientId: value '" + value + "' failed regex /^[a-z0-9][a-z0-9_-]{2,63}$/", retryable: false }));
  }
  return ok(value as ClientId);
}

export function asEngagementId(value: string): Result<EngagementId> {
  if (typeof value !== 'string') {
    return err(makeError({ class: 'validation', code: 'kernel.invalid_id', userMessage: 'Invalid identifier format.', operatorDetail: 'asEngagementId: expected string, got ' + typeof value, retryable: false }));
  }
  if (!ID_REGEX.test(value)) {
    return err(makeError({ class: 'validation', code: 'kernel.invalid_id', userMessage: 'Invalid identifier format.', operatorDetail: "asEngagementId: value '" + value + "' failed regex /^[a-z0-9][a-z0-9_-]{2,63}$/", retryable: false }));
  }
  return ok(value as EngagementId);
}

export function asSubscriptionId(value: string): Result<SubscriptionId> {
  if (typeof value !== 'string') {
    return err(makeError({ class: 'validation', code: 'kernel.invalid_id', userMessage: 'Invalid identifier format.', operatorDetail: 'asSubscriptionId: expected string, got ' + typeof value, retryable: false }));
  }
  if (!ID_REGEX.test(value)) {
    return err(makeError({ class: 'validation', code: 'kernel.invalid_id', userMessage: 'Invalid identifier format.', operatorDetail: "asSubscriptionId: value '" + value + "' failed regex /^[a-z0-9][a-z0-9_-]{2,63}$/", retryable: false }));
  }
  return ok(value as SubscriptionId);
}

export function asVisitorSessionId(value: string): Result<VisitorSessionId> {
  if (typeof value !== 'string') {
    return err(makeError({ class: 'validation', code: 'kernel.invalid_id', userMessage: 'Invalid identifier format.', operatorDetail: 'asVisitorSessionId: expected string, got ' + typeof value, retryable: false }));
  }
  if (!ID_REGEX.test(value)) {
    return err(makeError({ class: 'validation', code: 'kernel.invalid_id', userMessage: 'Invalid identifier format.', operatorDetail: "asVisitorSessionId: value '" + value + "' failed regex /^[a-z0-9][a-z0-9_-]{2,63}$/", retryable: false }));
  }
  return ok(value as VisitorSessionId);
}

export function asRequestId(value: string): Result<RequestId> {
  if (typeof value !== 'string') {
    return err(makeError({ class: 'validation', code: 'kernel.invalid_id', userMessage: 'Invalid identifier format.', operatorDetail: 'asRequestId: expected string, got ' + typeof value, retryable: false }));
  }
  if (!ID_REGEX.test(value)) {
    return err(makeError({ class: 'validation', code: 'kernel.invalid_id', userMessage: 'Invalid identifier format.', operatorDetail: "asRequestId: value '" + value + "' failed regex /^[a-z0-9][a-z0-9_-]{2,63}$/", retryable: false }));
  }
  return ok(value as RequestId);
}

export function asArtifactId(value: string): Result<ArtifactId> {
  if (typeof value !== 'string') {
    return err(makeError({ class: 'validation', code: 'kernel.invalid_id', userMessage: 'Invalid identifier format.', operatorDetail: 'asArtifactId: expected string, got ' + typeof value, retryable: false }));
  }
  if (!ID_REGEX.test(value)) {
    return err(makeError({ class: 'validation', code: 'kernel.invalid_id', userMessage: 'Invalid identifier format.', operatorDetail: "asArtifactId: value '" + value + "' failed regex /^[a-z0-9][a-z0-9_-]{2,63}$/", retryable: false }));
  }
  return ok(value as ArtifactId);
}
