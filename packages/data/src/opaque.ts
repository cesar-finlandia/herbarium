// @fp/data opaque class - HOST-15, DATA-05 (DP-EXT-DATA)
export type OpaqueText = string & { readonly __opaque: true };

export const OPAQUE_PREFIX = 'opq1:';
export const OPAQUE_PLACEHOLDER = '[opaque]';

const BASE64_RE = /^[A-Za-z0-9+/_-]+={0,2}$/;
const EMBEDDED_RE = /opq1:[A-Za-z0-9+/_=-]+/g;

export function markOpaque(base64: string): OpaqueText {
  if (typeof base64 !== 'string') {
    throw new TypeError('data.opaque_invalid: value must be a string');
  }
  const body = base64.startsWith(OPAQUE_PREFIX) ? base64.slice(OPAQUE_PREFIX.length) : base64;
  if (body.length === 0 || !BASE64_RE.test(body)) {
    throw new TypeError('data.opaque_invalid: value must be non-empty base64 or base64url text');
  }
  return (OPAQUE_PREFIX + body) as OpaqueText;
}

export function unwrapOpaque(value: OpaqueText): string {
  return value.slice(OPAQUE_PREFIX.length);
}

export function isOpaque(value: unknown): value is OpaqueText {
  return typeof value === 'string' && value.startsWith(OPAQUE_PREFIX) && value.length > OPAQUE_PREFIX.length;
}

function redactString(value: string): string {
  return value.replace(EMBEDDED_RE, OPAQUE_PLACEHOLDER);
}

function walk(value: unknown, seen: WeakMap<object, unknown>): unknown {
  if (typeof value === 'string') return redactString(value);
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) return seen.get(value);
  if (Array.isArray(value)) {
    const out: unknown[] = [];
    seen.set(value, out);
    for (const item of value) out.push(walk(item, seen));
    return out;
  }
  if (value instanceof Map) {
    const out = new Map<unknown, unknown>();
    seen.set(value, out);
    for (const [k, v] of value) out.set(walk(k, seen), walk(v, seen));
    return out;
  }
  if (value instanceof Set) {
    const out = new Set<unknown>();
    seen.set(value, out);
    for (const v of value) out.add(walk(v, seen));
    return out;
  }
  if (value instanceof Error) {
    return { name: value.name, message: redactString(value.message) };
  }
  if (value instanceof Date || ArrayBuffer.isView(value) || value instanceof ArrayBuffer) return value;
  const out: Record<string, unknown> = {};
  seen.set(value, out);
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[redactString(k)] = walk(v, seen);
  }
  return out;
}

export function redactOpaque(value: unknown): unknown {
  return walk(value, new WeakMap<object, unknown>());
}
