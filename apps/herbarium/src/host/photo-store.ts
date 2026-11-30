// apps/herbarium/src/host/photo-store.ts — the device photograph store (DP-APP-HOST §5.2).
//
// One object store `photos` keyed by `ref` holds `{ bytes, mime }`. The model port reads
// photographs through it by the `photo:<ref>` lines of the prompt.
export type PhotoMime = "image/jpeg" | "image/png";

export interface PhotoRecord {
  bytes: Uint8Array;
  mime: PhotoMime;
}

export interface PhotoStore {
  put(ref: string, bytes: Uint8Array, mime: PhotoMime): Promise<void>;
  get(ref: string): Promise<PhotoRecord | null>;
  keys(): Promise<string[]>;
  close(): void;
}

const PHOTOS_STORE = "photos";

function requestDone<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("photo store request failed"));
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("photo store transaction failed"));
    transaction.onabort = () => reject(transaction.error ?? new Error("photo store transaction aborted"));
  });
}

export function openPhotoStore(factory: IDBFactory, name: string): Promise<PhotoStore> {
  let closed = false;

  const ready: Promise<void> = new Promise<void>((resolve, reject) => {
    const request = factory.open(name, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(PHOTOS_STORE)) {
        db.createObjectStore(PHOTOS_STORE, { keyPath: "ref" });
      }
    };
    request.onsuccess = () => {
      request.result.close();
      resolve();
    };
    request.onerror = () => reject(request.error ?? new Error("openPhotoStore: open failed"));
    request.onblocked = () => reject(new Error("openPhotoStore: open blocked"));
  });

  async function use<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => Promise<T>): Promise<T> {
    if (closed) throw new Error("openPhotoStore: the store is closed");
    await ready;
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = factory.open(name);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("openPhotoStore: open failed"));
    });
    try {
      const tx = db.transaction([PHOTOS_STORE], mode);
      const result = await fn(tx.objectStore(PHOTOS_STORE));
      await transactionDone(tx);
      return result;
    } finally {
      db.close();
    }
  }

  return ready.then(() => ({
    async put(ref, bytes, mime): Promise<void> {
      await use("readwrite", async (store) => {
        await requestDone(store.put({ ref, bytes: bytes.slice(), mime }));
      });
    },
    async get(ref): Promise<PhotoRecord | null> {
      return use("readonly", async (store) => {
        const found = (await requestDone(store.get(ref))) as { bytes: Uint8Array; mime: PhotoMime } | undefined;
        if (found === undefined) return null;
        return { bytes: found.bytes.slice(), mime: found.mime };
      });
    },
    async keys(): Promise<string[]> {
      return use("readonly", async (store) => {
        const keys = (await requestDone(store.getAllKeys())) as unknown;
        return Array.isArray(keys) ? keys.filter((key): key is string => typeof key === "string") : [];
      });
    },
    close() {
      closed = true;
    },
  }));
}
