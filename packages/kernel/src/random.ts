export interface RandomSource {
  float(): number;
  int(min: number, max: number): number;
  pick<T>(a: readonly T[]): T;
}

export const systemRandom: RandomSource = {
  float(): number {
    return Math.random();
  },
  int(min: number, max: number): number {
    if (max <= min) {
      throw new Error('RandomSource.int: max must be > min');
    }
    return Math.floor(Math.random() * (max - min)) + min;
  },
  pick<T>(a: readonly T[]): T {
    if (a.length === 0) {
      throw new Error('RandomSource.pick: empty array');
    }
    return a[Math.floor(Math.random() * a.length)] as T;
  },
};

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return function () {
    state += 0x6d2b79f5;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededRandom(seed: number): RandomSource {
  const prng = mulberry32(seed);
  return {
    float(): number {
      return prng();
    },
    int(min: number, max: number): number {
      if (max <= min) {
        throw new Error('RandomSource.int: max must be > min');
      }
      return Math.floor(prng() * (max - min)) + min;
    },
    pick<T>(a: readonly T[]): T {
      if (a.length === 0) {
        throw new Error('RandomSource.pick: empty array');
      }
      return a[Math.floor(prng() * a.length)] as T;
    },
  };
}
