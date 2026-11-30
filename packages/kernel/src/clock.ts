export interface Clock {
  now(): Date;
  sleep(ms: number): Promise<void>;
}

export const systemClock: Clock = {
  now() {
    return new Date();
  },
  async sleep(ms: number): Promise<void> {
    return new Promise((resolve) => (globalThis as unknown as { setTimeout: (cb: () => void, ms: number) => unknown }).setTimeout(resolve, ms));
  },
};

export function fixedClock(iso: string): Clock {
  const base = new Date(iso);
  if (isNaN(base.getTime())) {
    throw new RangeError('fixedClock: invalid ISO ' + iso);
  }
  let ms = base.getTime();
  return {
    now() {
      return new Date(ms);
    },
    async sleep(delta: number): Promise<void> {
      ms += delta;
      // Yield to the real event loop so tight claim loops (worker) don't starve
      // real timers (vitest setTimeout, Promise callbacks) when fixedClock is used.
      // Virtual time advances instantly, but we still need a microtask + timer tick.
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    },
  };
}

export interface IdGenerator {
  next(prefix: string): string;
}

export const ULID_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

function encodeTime(timeMs: number): string {
  let mod = timeMs;
  let out = '';
  for (let i = 9; i >= 0; i--) {
    const charIndex = mod % 32;
    out = ULID_ALPHABET[charIndex] + out;
    mod = Math.floor(mod / 32);
  }
  return out;
}

function encodeRandomFromBytes(bytes: Uint8Array): string {
  let out = '';
  let buffer = 0;
  let bits = 0;
  let idx = 0;
  for (let i = 0; i < 16; i++) {
    while (bits < 5) {
      const b = bytes[idx++] ?? 0;
      buffer = (buffer << 8) | b;
      bits += 8;
    }
    bits -= 5;
    const index = (buffer >> bits) & 31;
    out += ULID_ALPHABET[index] ?? '';
    buffer &= bits > 0 ? (1 << bits) - 1 : 0;
  }
  return out;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return function () {
    state += 0x6d2b79f5;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pseudoBytes(prng: () => number): Uint8Array {
  const bytes = new Uint8Array(10);
  for (let i = 0; i < 10; i++) {
    bytes[i] = Math.floor(prng() * 256);
  }
  return bytes;
}

/**
 * A ULID, rendered in lower case.
 *
 * Every branded id in `@fp/kernel` validates against `/^[a-z0-9][a-z0-9_-]{2,63}$/`
 * (Blueprint §2.4.1), so an upper-case ULID is an id this platform's own validators reject:
 * `asVisitorSessionId(ids.next('visitor'))` failed on every id the generator produced.
 * Crockford base32 is case-insensitive and the lower-case alphabet keeps digits before
 * letters, so lexicographic ordering — the property a ULID exists for — is unchanged.
 */
function encodeUlid(timeMs: number, randBytes: Uint8Array): string {
  return (encodeTime(timeMs) + encodeRandomFromBytes(randBytes)).toLowerCase();
}

export const ulidGenerator: IdGenerator = {
  next(prefix: string): string {
    const now = Date.now();
    const rb = new Uint8Array(10);
    const gCrypto = (globalThis as unknown as { crypto?: { getRandomValues?: (a: Uint8Array) => void } }).crypto;
    if (gCrypto?.getRandomValues) {
      gCrypto.getRandomValues(rb);
    } else {
      for (let i = 0; i < 10; i++) rb[i] = Math.floor(Math.random() * 256);
    }
    const ulid = encodeUlid(now, rb);
    return prefix + '_' + ulid;
  },
};

export function seededIdGenerator(seed: number): IdGenerator {
  let ctr = 0;
  const prng = mulberry32(seed);
  const baseTime = 1700000000000;
  return {
    next(prefix: string): string {
      const t = baseTime + ctr++;
      const rb = pseudoBytes(prng);
      const ulid = encodeUlid(t, rb);
      return prefix + '_' + ulid;
    },
  };
}
