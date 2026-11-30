import type { TenantId, ProductId } from './ids.js';
import type { Clock } from './clock.js';

export interface FlagContext {
  tenantId?: TenantId;
  productId?: ProductId;
}

export interface FlagStore {
  read(key: string): Promise<string | null>;
}

export interface FlagReader {
  isEnabled(key: string, ctx: FlagContext, defaultValue: boolean): Promise<boolean>;
  killSwitchOpen(key: string, ctx: FlagContext): Promise<boolean>;
  /**
   * Read a flag's raw string value.
   *
   * `FlagStore.read` has always returned `string | null`, but the reader only ever exposed
   * boolean views of it, so the one durable, cross-process, operator-writable key-value store in
   * the platform could hold nothing but "true" and "false". Anything an operator needed to change
   * at runtime and was not a boolean -- a model id, for instance -- had to be a code literal and
   * therefore a deploy.
   *
   * Same store, same TTL cache, same 2s timeout and same fail-safe as `isEnabled`: on any error
   * or missing key the default is returned, so a flag store outage degrades to the built-in value
   * rather than breaking the call.
   */
  getString(key: string, ctx: FlagContext, defaultValue: string): Promise<string>;
}

export const inMemoryFlagStore: FlagStore & { write(key: string, value: string | null): void; clear(): void } = (() => {
  const _mem = new Map<string, string>();
  return {
    async read(key: string): Promise<string | null> {
      return _mem.get(key) ?? null;
    },
    write(key: string, value: string | null): void {
      if (value === null) _mem.delete(key);
      else _mem.set(key, value);
    },
    clear(): void {
      _mem.clear();
    },
  };
})();

export function createFlagReader(store: FlagStore, clock: Clock, ttlMs: number): FlagReader {
  const ttl = ttlMs < 0 ? 0 : ttlMs;
  const cache = new Map<string, { value: string | null; expiresAt: number }>();

  async function privateRead(key: string): Promise<string | null> {
    const entry = cache.get(key);
    const now = clock.now().getTime();
    if (entry !== undefined && now < entry.expiresAt) {
      return entry.value;
    }
    let timeoutId: unknown;
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutId = (globalThis as unknown as { setTimeout: (cb: () => void, ms: number) => unknown }).setTimeout(() => reject(new Error('FlagStore timeout')), 2000);
    });
    try {
      const value = await Promise.race([store.read(key), timeoutPromise]);
      if (timeoutId !== undefined) (globalThis as unknown as { clearTimeout: (id: unknown) => void }).clearTimeout(timeoutId);
      const expiresAt = clock.now().getTime() + ttl;
      cache.set(key, { value, expiresAt });
      return value;
    } catch {
      if (timeoutId !== undefined) (globalThis as unknown as { clearTimeout: (id: unknown) => void }).clearTimeout(timeoutId);
      return null;
    }
  }

  async function isEnabled(key: string, ctx: FlagContext, defaultValue: boolean): Promise<boolean> {
    try {
      const v = await privateRead(key);
      if (v === null) return defaultValue;
      if (v === 'true') return true;
      if (v === 'false') return false;
      return defaultValue;
    } catch {
      return defaultValue;
    }
  }

  async function killSwitchOpen(key: string, ctx: FlagContext): Promise<boolean> {
    return isEnabled('kill.' + key, ctx, false);
  }

  async function getString(key: string, ctx: FlagContext, defaultValue: string): Promise<string> {
    void ctx;
    try {
      const v = await privateRead(key);
      if (v === null) return defaultValue;
      const trimmed = v.trim();
      return trimmed.length === 0 ? defaultValue : trimmed;
    } catch {
      return defaultValue;
    }
  }

  return {
    isEnabled,
    killSwitchOpen,
    getString,
  };
}
