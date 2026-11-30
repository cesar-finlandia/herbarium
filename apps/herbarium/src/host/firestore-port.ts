// apps/herbarium/src/host/firestore-port.ts — the Firestore port behind the files port (DP-CLOUD-SYNC §5).
//
// The Firebase identity is the custom token of the platform session, with no second sign-in:
// a signed-in Firebase user is reused, otherwise POST /api/firebase-token mints one. A write
// counts only after the server accepts it: every Firestore call is raced against SYNC_TIMEOUT_MS
// and `put` resolves only when `setDoc` resolves, which for the web SDK is the server's
// acknowledgement. No token, config value or document body is written to the console.
import type { FirebaseApp } from "firebase/app";
import { getAuth, signInWithCustomToken } from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocsFromServer,
  getFirestore,
  setDoc,
} from "firebase/firestore";
import { SyncNotConfigured } from "./sync-store.js";
import type { SyncIdentity, SyncStorePort } from "./sync-store.js";

export const SYNC_TIMEOUT_MS = 15000;

export interface FirestoreSyncDeps {
  app: () => FirebaseApp | null;
  fetcher: typeof fetch;
  online: () => boolean;
}

function withTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error("sync.timeout")), SYNC_TIMEOUT_MS);
  });
  return Promise.race([work, timeout]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

export function createFirestoreSync(deps: FirestoreSyncDeps): {
  port: SyncStorePort;
  identity: SyncIdentity;
} {
  function firestore(): ReturnType<typeof getFirestore> {
    const app = deps.app();
    if (app === null) throw new SyncNotConfigured("firebase app is not initialised");
    return getFirestore(app);
  }
  function checkOnline(): void {
    if (!deps.online()) throw new Error("sync.offline");
  }
  const identity: SyncIdentity = {
    async principalId() {
      const app = deps.app();
      if (app === null) throw new SyncNotConfigured("firebase app is not initialised");
      const auth = getAuth(app);
      if (auth.currentUser !== null) return auth.currentUser.uid;
      const response = await deps.fetcher.call(undefined, "/api/firebase-token", {
        method: "POST",
        credentials: "include",
      });
      if (response.status === 401) return null;
      if (response.status === 503) throw new SyncNotConfigured("firebase admin is not configured");
      if (response.status !== 200) throw new Error("sync.token_failed");
      const body = (await response.json()) as { token?: unknown };
      if (typeof body.token !== "string" || body.token === "") throw new Error("sync.token_failed");
      const credential = await signInWithCustomToken(auth, body.token);
      return credential.user.uid;
    },
  };
  const port: SyncStorePort = {
    async put(path, json) {
      checkOnline();
      await withTimeout(setDoc(doc(firestore(), path), { json }));
    },
    async list(collectionPath) {
      checkOnline();
      const snapshot = await withTimeout(getDocsFromServer(collection(firestore(), collectionPath)));
      return snapshot.docs.map((entry) => entry.id);
    },
    async get(path) {
      checkOnline();
      const snapshot = await withTimeout(getDocFromServer(doc(firestore(), path)));
      if (!snapshot.exists()) return null;
      const data = snapshot.data() as { json?: unknown };
      return typeof data.json === "string" ? data.json : null;
    },
    async remove(path) {
      checkOnline();
      await withTimeout(deleteDoc(doc(firestore(), path)));
    },
  };
  return { port, identity };
}
