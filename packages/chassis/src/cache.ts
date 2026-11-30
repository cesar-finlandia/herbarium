// @fp/chassis cache — golden cache file mapping
//
// DP-LL-PROFILE A3 (LLP-04): the filesystem is a pluggable store behind ResponseCacheStore.
// Callers that always pass a store (e.g. a Workers composition root passing
// memoryResponseCacheStore()) never touch node:fs, so a bundler drops it. The default
// single-argument behaviour is byte-identical to the original implementation.

export interface ResponseCache {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  has(key: string): Promise<boolean>;
  keys(): Promise<string[]>;
}

export interface ResponseCacheStore {
  read(key: string): Promise<string | null>;
  write(key: string, value: string): Promise<void>;
  list(): Promise<string[]>;
}

export function memoryResponseCacheStore(): ResponseCacheStore {
  const map = new Map<string, string>();
  return {
    async read(key: string): Promise<string | null> {
      return map.get(key) ?? null;
    },
    async write(key: string, value: string): Promise<void> {
      map.set(key, value);
    },
    async list(): Promise<string[]> {
      return [...map.keys()];
    },
  };
}

function defaultFileStore(baseDir: string): ResponseCacheStore {
  function sanitize(key: string): string {
    const step1 = key.split("/").join("__");
    const step2 = step1.replace(/[^a-zA-Z0-9._-]/g, "_");
    return baseDir + "/" + step2 + ".json";
  }
  return {
    async read(key: string): Promise<string | null> {
      const { readFile } = await import("node:fs/promises");
      const file = sanitize(key);
      try {
        const content = await readFile(file, "utf8");
        return content;
      } catch {
        return null;
      }
    },
    async write(key: string, value: string): Promise<void> {
      const { mkdir, writeFile } = await import("node:fs/promises");
      const file = sanitize(key);
      await mkdir(baseDir, { recursive: true });
      await writeFile(file, value, "utf8");
    },
    async list(): Promise<string[]> {
      const { readdir } = await import("node:fs/promises");
      try {
        const entries = await readdir(baseDir);
        return entries.filter((e: string) => e.endsWith(".json")).map((e: string) => e.slice(0, -5));
      } catch {
        return [];
      }
    },
  };
}

export function openResponseCache(dir: string, store?: ResponseCacheStore): ResponseCache {
  const s = store ?? defaultFileStore(dir);
  async function get(key: string): Promise<string | null> {
    return s.read(key);
  }
  async function set(key: string, value: string): Promise<void> {
    await s.write(key, value);
  }
  async function has(key: string): Promise<boolean> {
    const v = await s.read(key);
    return v !== null;
  }
  async function keys(): Promise<string[]> {
    return s.list();
  }
  return { get, set, has, keys };
}
