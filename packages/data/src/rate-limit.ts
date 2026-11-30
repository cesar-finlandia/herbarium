// @fp/data edge rate limiter - HOST-18, QTA-05 (DP-EXT-DATA)
import type { DataLayer } from './index.js';
import { getInternals } from './internals.js';

export interface RateRule { id: string; limit: number; windowSeconds: number; scope: 'account' | 'ip' | 'credential' }
export interface RateStore { hit(key: string, windowSeconds: number, now: Date): Promise<number> }

const RULE_ID_RE = /^[a-z][a-z0-9.-]{1,63}$/;
const SCOPES = ['account', 'ip', 'credential'];
export const RATE_STORE_FAILURE_RETRY_SECONDS = 60;

export function createRateLimiter(deps: { store: RateStore; now: () => Date; rules: RateRule[] }): {
  check(ruleId: string, key: string): Promise<{ allowed: true } | { allowed: false; retryAfterSeconds: number }>;
  register(): RateRule[];
} {
  const byId = new Map<string, RateRule>();
  for (const rule of deps.rules) {
    if (!RULE_ID_RE.test(rule.id)) throw new RangeError(`data.rate_rule_invalid: id ${rule.id}`);
    if (!Number.isInteger(rule.limit) || rule.limit < 1) throw new RangeError(`data.rate_rule_invalid: limit of ${rule.id}`);
    if (!Number.isInteger(rule.windowSeconds) || rule.windowSeconds < 1 || rule.windowSeconds > 604800) {
      throw new RangeError(`data.rate_rule_invalid: windowSeconds of ${rule.id}`);
    }
    if (!SCOPES.includes(rule.scope)) throw new RangeError(`data.rate_rule_invalid: scope of ${rule.id}`);
    if (byId.has(rule.id)) throw new RangeError(`data.rate_rule_duplicate: ${rule.id}`);
    byId.set(rule.id, { id: rule.id, limit: rule.limit, windowSeconds: rule.windowSeconds, scope: rule.scope });
  }
  return {
    async check(ruleId, key) {
      const rule = byId.get(ruleId);
      if (rule === undefined) throw new Error(`data.rate_rule_unknown: ${ruleId}`);
      if (typeof key !== 'string' || key.length === 0 || key.length > 256) {
        throw new RangeError('data.rate_key_invalid: key must be 1..256 characters');
      }
      const now = deps.now();
      const windowMs = rule.windowSeconds * 1000;
      const windowEndMs = (Math.floor(now.getTime() / windowMs) + 1) * windowMs;
      const retryAfterSeconds = Math.max(1, Math.ceil((windowEndMs - now.getTime()) / 1000));
      let hits: number;
      try {
        hits = await deps.store.hit(`${rule.id}|${key}`, rule.windowSeconds, now);
      } catch {
        return { allowed: false, retryAfterSeconds: RATE_STORE_FAILURE_RETRY_SECONDS };
      }
      return hits <= rule.limit ? { allowed: true } : { allowed: false, retryAfterSeconds };
    },
    register() {
      return [...byId.values()]
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
        .map((r) => ({ ...r }));
    },
  };
}

type UnsafeSql = { unsafe(text: string, params?: unknown[]): Promise<Record<string, unknown>[]> };

export function createPgRateStore(data: DataLayer): RateStore & { purgeExpired(now: Date): Promise<number> } {
  const sql = getInternals(data).pool as unknown as UnsafeSql;
  return {
    async hit(key: string, windowSeconds: number, now: Date): Promise<number> {
      const windowMs = windowSeconds * 1000;
      const bucket = Math.floor(now.getTime() / windowMs);
      const expiresAt = new Date((bucket + 2) * windowMs).toISOString();
      const rows = await sql.unsafe(
        'INSERT INTO rate_limit_hits (key, bucket, hits, expires_at) VALUES ($1, $2, 1, $3) ' +
          'ON CONFLICT (key, bucket) DO UPDATE SET hits = rate_limit_hits.hits + 1 RETURNING hits',
        [key, bucket, expiresAt],
      );
      return Number(rows[0]?.['hits']);
    },
    async purgeExpired(now: Date): Promise<number> {
      const rows = await sql.unsafe('DELETE FROM rate_limit_hits WHERE expires_at < $1 RETURNING 1 AS gone', [now.toISOString()]);
      return rows.length;
    },
  };
}

export const PLATFORM_RATE_RULES: RateRule[] = [
  { id: 'vault.unlock-params.account', limit: 30, windowSeconds: 3600, scope: 'account' },
  { id: 'vault.unlock-params.ip', limit: 60, windowSeconds: 3600, scope: 'ip' },
  { id: 'sync.write.account', limit: 600, windowSeconds: 60, scope: 'account' },
  { id: 'sync.write.ip', limit: 1200, windowSeconds: 60, scope: 'ip' },
  { id: 'export.request.account', limit: 3, windowSeconds: 86400, scope: 'account' },
  { id: 'export.request.ip', limit: 10, windowSeconds: 86400, scope: 'ip' },
  { id: 'pairing.wrong-code.account', limit: 5, windowSeconds: 3600, scope: 'account' },
  { id: 'pairing.wrong-code.ip', limit: 20, windowSeconds: 3600, scope: 'ip' },
  { id: 'helper.request.account', limit: 240, windowSeconds: 60, scope: 'account' },
  { id: 'helper.request.credential', limit: 120, windowSeconds: 60, scope: 'credential' },
];

export function formatRateRegister(rules: RateRule[]): string[] {
  return [...rules]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((r) => `${r.id} | ${r.scope} | ${r.limit} per ${r.windowSeconds} seconds`);
}
