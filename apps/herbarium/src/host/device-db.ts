// apps/herbarium/src/host/device-db.ts — the device database and files port (DP-APP-HOST §5.1).
//
// One IndexedDB database holds one object store per entity (created lazily: a store is
// created by a version upgrade the first time an unknown entity is used), one `__files`
// store for the files port and one `__counters` store for the per-entity id counters.
// Every IndexedDB failure becomes `device.storage`; the web module shows
// `This browser blocks storage on the device.`
import { err, makeError, ok } from "@fp/kernel";
import type { Result } from "@fp/kernel";
import type { ArtifactId, TenantId, ProductId } from "@fp/kernel";
import type { DbPort, FilesPort } from "@fp/contract";
import type { ArtifactReference } from "@fp/contract";

const FILES_STORE = "__files";
const COUNTERS_STORE = "__counters";
const DEVICE_TENANT = "device" as TenantId;
const PRODUCT_ID = "herbarium" as ProductId;
/** Blob URLs live for the document lifetime; the stored TTL answers the port's shape. */
const SIGNED_URL_TTL_SECONDS = 3600;

export interface DeviceStore {
  db: DbPort;
  files: FilesPort;
  close(): void;
}

function storageError(detail: string): Result<never> {
  return err(
    makeError({
      class: "internal",
      code: "device.storage",
      userMessage: "The storage of this device did not answer.",
      operatorDetail: detail,
      retryable: false,
    }),
  );
}

function detailOf(cause: unknown): string {
  if (cause instanceof Error) return `openDeviceDb: ${cause.message}`;
  return `openDeviceDb: ${String(cause)}`;
}

function requestDone<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("indexeddb request failed"));
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("indexeddb transaction failed"));
    transaction.onabort = () => reject(transaction.error ?? new Error("indexeddb transaction aborted"));
  });
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", copy);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function compareAsc(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === undefined || a === null) return -1;
  if (b === undefined || b === null) return 1;
  if (typeof a === "number" && typeof b === "number") return a < b ? -1 : 1;
  return String(a) < String(b) ? -1 : 1;
}

interface FileRecord {
  key: string;
  body: Uint8Array;
  contentType: string;
  retentionClass: ArtifactReference["retentionClass"];
  sizeBytes: number;
  checksumSha256: string;
}

function referenceOf(record: FileRecord): ArtifactReference {
  return {
    artifactId: record.key as ArtifactId,
    tenantId: DEVICE_TENANT,
    productId: PRODUCT_ID,
    key: record.key,
    contentType: record.contentType,
    sizeBytes: record.sizeBytes,
    checksumSha256: record.checksumSha256,
    retentionClass: record.retentionClass,
    maxSignedTtlSeconds: SIGNED_URL_TTL_SECONDS,
  };
}

export function openDeviceDb(factory: IDBFactory, name: string): Promise<DeviceStore> {
  let version = 0;
  let closed = false;
  // Every call opens its own connection and closes it afterwards. Overlapping
  // calls therefore hold several connections at once; when one of them must
  // create a missing store (a version upgrade), the upgrade starts out blocked
  // on the other open connections and fails the whole select. That is exactly
  // what hid the first outing sheet in long seed sessions (two overlapping
  // manage_outing reads, one needs the outing_target store): the storage error
  // surfaces pages away as "Something went wrong." Serialize the bodies so a
  // version upgrade never contends with our own connections. A `blocked` event
  // after this can only come from another tab holding the database open, and
  // still fails fast (the error stays retryable).

  function openAt(openVersion: number | undefined, create: readonly string[]): Promise<IDBDatabase> {
    return new Promise<IDBDatabase>((resolve, reject) => {
      const request = openVersion === undefined ? factory.open(name) : factory.open(name, openVersion);
      request.onupgradeneeded = () => {
        const db = request.result;
        for (const store of [FILES_STORE, COUNTERS_STORE, ...create]) {
          if (db.objectStoreNames.contains(store)) continue;
          if (store === COUNTERS_STORE) {
            db.createObjectStore(store);
          } else {
            db.createObjectStore(store, { keyPath: store === FILES_STORE ? "key" : "id" });
          }
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("openDeviceDb: open failed"));
      request.onblocked = () => reject(new Error("openDeviceDb: open blocked"));
    });
  }

  const ready: Promise<void> = openAt(undefined, [])
    .then((db) => {
      version = db.version;
      db.close();
    })
    .catch((cause: unknown) => {
      throw new Error(detailOf(cause));
    });

  let chain: Promise<void> = Promise.resolve();
  async function use<T>(stores: readonly string[], mode: IDBTransactionMode, fn: (tx: IDBTransaction) => Promise<T>): Promise<T> {
    if (closed) throw new Error("openDeviceDb: the store is closed");
    await ready;
    const run = chain.then(async () => {
      let db = await openAt(version, []);
      version = db.version;
      const missing = stores.filter((store) => !db.objectStoreNames.contains(store));
      if (missing.length > 0) {
        const current = db.version;
        db.close();
        version = current + 1;
        db = await openAt(version, missing);
        version = db.version;
      }
      try {
        const tx = db.transaction([...stores], mode);
        const result = await fn(tx);
        await transactionDone(tx);
        return result;
      } finally {
        db.close();
      }
    });
    chain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  function matches(row: Record<string, unknown>, where: Record<string, unknown>): boolean {
    return Object.entries(where).every(([key, value]) => row[key] === value);
  }

  const db: DbPort = {
    async insert(entity, row) {
      try {
        const now = new Date().toISOString();
        const id = await use([entity, COUNTERS_STORE], "readwrite", async (tx) => {
          const counters = tx.objectStore(COUNTERS_STORE);
          const current = ((await requestDone(counters.get(entity))) as number | undefined) ?? 0;
          const next = current + 1;
          await requestDone(counters.put(next, entity));
          const generated = `${entity}-${next}`;
          const stored = { ...row, id: generated, tenant_id: DEVICE_TENANT, created_at: now, updated_at: now };
          await requestDone(tx.objectStore(entity).put(stored));
          return generated;
        });
        return ok({ id });
      } catch (cause) {
        return storageError(detailOf(cause));
      }
    },

    async select(entity, where, opts) {
      try {
        const all = await use([entity], "readonly", async (tx) => {
          return (await requestDone(tx.objectStore(entity).getAll())) as Record<string, unknown>[];
        });
        let out = all.filter((row) => matches(row, where));
        if (opts?.orderBy !== undefined) {
          const key = opts.orderBy;
          out = [...out].sort((a, b) => compareAsc(a[key], b[key]));
        }
        if (opts?.offset !== undefined) out = out.slice(opts.offset);
        if (opts?.limit !== undefined) out = out.slice(0, opts.limit);
        return ok(out);
      } catch (cause) {
        return storageError(detailOf(cause));
      }
    },

    async update(entity, where, patch) {
      try {
        const now = new Date().toISOString();
        const updated = await use([entity], "readwrite", async (tx) => {
          const store = tx.objectStore(entity);
          const all = (await requestDone(store.getAll())) as Record<string, unknown>[];
          let count = 0;
          for (const row of all) {
            if (!matches(row, where)) continue;
            await requestDone(store.put({ ...row, ...patch, updated_at: now }));
            count += 1;
          }
          return count;
        });
        return ok({ updated });
      } catch (cause) {
        return storageError(detailOf(cause));
      }
    },

    async delete(entity, where) {
      try {
        const deleted = await use([entity], "readwrite", async (tx) => {
          const store = tx.objectStore(entity);
          const all = (await requestDone(store.getAll())) as Record<string, unknown>[];
          let count = 0;
          for (const row of all) {
            if (!matches(row, where)) continue;
            await requestDone(store.delete(String(row["id"])));
            count += 1;
          }
          return count;
        });
        return ok({ deleted });
      } catch (cause) {
        return storageError(detailOf(cause));
      }
    },
  };

  const files: FilesPort = {
    async put(key, body, meta) {
      try {
        const checksumSha256 = await sha256Hex(body);
        const record: FileRecord = {
          key,
          body: body.slice(),
          contentType: meta.contentType,
          retentionClass: meta.retentionClass,
          sizeBytes: body.byteLength,
          checksumSha256,
        };
        await use([FILES_STORE], "readwrite", async (tx) => {
          await requestDone(tx.objectStore(FILES_STORE).put(record));
        });
        return ok(referenceOf(record));
      } catch (cause) {
        return storageError(detailOf(cause));
      }
    },

    async get(artifactId) {
      try {
        const record = await use([FILES_STORE], "readonly", async (tx) => {
          return ((await requestDone(tx.objectStore(FILES_STORE).get(String(artifactId)))) as FileRecord | undefined) ?? null;
        });
        if (record === null) {
          return err(
            makeError({
              class: "not_found",
              code: "device.file_missing",
              userMessage: "The file is not on this device.",
              operatorDetail: `openDeviceDb: no file for ${String(artifactId)}`,
              retryable: false,
            }),
          );
        }
        return ok(record.body.slice());
      } catch (cause) {
        return storageError(detailOf(cause));
      }
    },

    async signedUrl(artifactId, _ttlSeconds) {
      try {
        const record = await use([FILES_STORE], "readonly", async (tx) => {
          return ((await requestDone(tx.objectStore(FILES_STORE).get(String(artifactId)))) as FileRecord | undefined) ?? null;
        });
        if (record === null) {
          return err(
            makeError({
              class: "not_found",
              code: "device.file_missing",
              userMessage: "The file is not on this device.",
              operatorDetail: `openDeviceDb: no file for ${String(artifactId)}`,
              retryable: false,
            }),
          );
        }
        return ok(URL.createObjectURL(new Blob([record.body.slice().buffer as ArrayBuffer], { type: record.contentType })));
      } catch (cause) {
        return storageError(detailOf(cause));
      }
    },

    async list(prefix) {
      try {
        const all = await use([FILES_STORE], "readonly", async (tx) => {
          return (await requestDone(tx.objectStore(FILES_STORE).getAll())) as FileRecord[];
        });
        return ok(all.filter((record) => record.key.startsWith(prefix)).map(referenceOf));
      } catch (cause) {
        return storageError(detailOf(cause));
      }
    },

    async remove(artifactId) {
      try {
        const removed = await use([FILES_STORE], "readwrite", async (tx) => {
          const store = tx.objectStore(FILES_STORE);
          const existing = (await requestDone(store.get(String(artifactId)))) as FileRecord | undefined;
          if (existing === undefined) return false;
          await requestDone(store.delete(String(artifactId)));
          return true;
        });
        return ok({ removed });
      } catch (cause) {
        return storageError(detailOf(cause));
      }
    },
  };

  return ready.then(() => ({
    db,
    files,
    close() {
      closed = true;
    },
  }));
}
