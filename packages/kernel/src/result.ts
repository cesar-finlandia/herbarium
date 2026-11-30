import type { PlatformError } from './errors.js';

export interface DegradedInfo {
  reason: string;
  fallbackSource: 'cache' | 'secondary_provider' | 'replay' | 'synthetic' | 'partial' | 'canned';
  partial: boolean;
  sourceDetail?: string;
}

export type Result<T> =
  | { status: 'ok'; value: T }
  | { status: 'error'; error: PlatformError }
  | { status: 'degraded'; value: T; degraded: DegradedInfo };

export function ok<T>(value: T): Result<T> {
  return { status: 'ok', value };
}

export function err(e: PlatformError): Result<never> {
  return { status: 'error', error: e };
}

export function degraded<T>(value: T, d: DegradedInfo): Result<T> {
  return { status: 'degraded', value, degraded: d };
}

export function isOk<T>(r: Result<T>): r is { status: 'ok'; value: T } {
  return r.status === 'ok';
}

export function isErr<T>(r: Result<T>): r is { status: 'error'; error: PlatformError } {
  return r.status === 'error';
}

export function isDegraded<T>(r: Result<T>): r is { status: 'degraded'; value: T; degraded: DegradedInfo } {
  return r.status === 'degraded';
}

export function unwrapOr<T>(r: Result<T>, fallback: T): T {
  if (r.status === 'ok' || r.status === 'degraded') {
    return r.value;
  }
  return fallback;
}

export function mapResult<A, B>(r: Result<A>, f: (a: A) => B): Result<B> {
  if (r.status === 'ok') {
    return ok(f(r.value));
  }
  if (r.status === 'degraded') {
    return degraded(f(r.value), r.degraded);
  }
  return r as unknown as Result<B>;
}
