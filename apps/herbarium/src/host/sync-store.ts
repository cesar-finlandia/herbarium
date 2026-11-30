// apps/herbarium/src/host/sync-store.ts — the cloud store (DP-CLOUD-SYNC §5).
//
// Records reach Firestore once and in order through the records module and this adapter.
// `put` accepts only keys that start with `sync/`; anything else is refused here and the
// caller passes it to the device files port instead. The key `sync/<syncKey>/<revision>.json`
// is the document `users/<uid>/sync/<syncKey>-<revision>` with the single field `json`.
// The document id splits at its LAST `-`: the part before is `syncKey`, after is `revision`.
import { err, makeError, ok } from "@fp/kernel";
import type { Result } from "@fp/kernel";
import type { ArtifactId, TenantId, ProductId } from "@fp/kernel";
import type { FilesPort } from "@fp/contract";

export interface SyncStorePort {
  put(path: string, json: string): Promise<void>;
  list(collectionPath: string): Promise<string[]>;
  get(path: string): Promise<string | null>;
  remove(path: string): Promise<void>;
}

export interface SyncIdentity {
  principalId(): Promise<string | null>;
}

export class SyncNotConfigured extends Error {}

const PRODUCT_ID = "herbarium" as ProductId;

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", copy);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function outsideSync(key: string): Result<never> {
  return err(
    makeError({
      class: "validation",
      code: "sync.outside_sync",
      userMessage: "Only sync documents go to the cloud store.",
      operatorDetail: `createSyncStore: key outside sync/ ${key}`,
      retryable: false,
    }),
  );
}

function signedOut(op: string): Result<never> {
  return err(
    makeError({
      class: "authorization",
      code: "store.signed_out",
      userMessage: "You are signed out; sign in to sync.",
      operatorDetail: `createSyncStore: ${op} without a principal`,
      retryable: false,
    }),
  );
}

function notConfigured(op: string): Result<never> {
  return err(
    makeError({
      class: "upstream_unavailable",
      code: "store.not_configured",
      userMessage: "Cloud sync is not set up.",
      operatorDetail: `createSyncStore: ${op} with an unconfigured cloud`,
      retryable: false,
    }),
  );
}

function unavailable(op: string): Result<never> {
  return err(
    makeError({
      class: "upstream_unavailable",
      code: "store.unavailable",
      userMessage: "The cloud store is not reachable.",
      operatorDetail: `createSyncStore: ${op} failed against the cloud`,
      retryable: true,
    }),
  );
}

function docPath(uid: string, key: string): string {
  const rest = key.slice("sync/".length).replace(/\//g, "-").replace(/\.json$/, "");
  return `users/${uid}/sync/${rest}`;
}

function docKey(uid: string, id: string): { key: string; artifactId: string } {
  const cut = id.lastIndexOf("-");
  const syncKey = cut === -1 ? id : id.slice(0, cut);
  const revision = cut === -1 ? "" : id.slice(cut + 1);
  return { key: `sync/${syncKey}/${revision}.json`, artifactId: `users/${uid}/sync/${id}` };
}

export function createSyncStore(
  port: SyncStorePort,
  identity: SyncIdentity,
): Required<Pick<FilesPort, "put" | "get" | "list" | "remove">> {
  async function principal(op: string): Promise<string | Result<never>> {
    let uid: string | null;
    try {
      uid = await identity.principalId();
    } catch (error) {
      if (error instanceof SyncNotConfigured) return notConfigured(op);
      return unavailable(op);
    }
    if (uid === null) return signedOut(op);
    return uid;
  }
  return {
    async put(key, body, meta) {
      if (!key.startsWith("sync/")) return outsideSync(key);
      const uid = await principal("put");
      if (typeof uid !== "string") return uid;
      const path = docPath(uid, key);
      const json = new TextDecoder().decode(body);
      try {
        await port.put(path, json);
      } catch (error) {
        if (error instanceof SyncNotConfigured) return notConfigured("put");
        return unavailable("put");
      }
      const checksumSha256 = await sha256Hex(body);
      return ok({
        artifactId: path as ArtifactId,
        tenantId: uid as TenantId,
        productId: PRODUCT_ID,
        key,
        contentType: meta.contentType,
        sizeBytes: body.byteLength,
        checksumSha256,
        retentionClass: meta.retentionClass,
        maxSignedTtlSeconds: 0,
      });
    },
    async list(prefix) {
      if (prefix !== "sync/") return outsideSync(prefix);
      const uid = await principal("list");
      if (typeof uid !== "string") return uid;
      let ids: string[];
      try {
        ids = await port.list(`users/${uid}/sync`);
      } catch (error) {
        if (error instanceof SyncNotConfigured) return notConfigured("list");
        return unavailable("list");
      }
      return ok(
        ids.map((id) => {
          const ref = docKey(uid, id);
          return {
            artifactId: ref.artifactId as ArtifactId,
            tenantId: uid as TenantId,
            productId: PRODUCT_ID,
            key: ref.key,
            contentType: "application/json",
            sizeBytes: 0,
            checksumSha256: "",
            retentionClass: "standard_1y" as const,
            maxSignedTtlSeconds: 0,
          };
        }),
      );
    },
    async get(artifactId) {
      const uid = await principal("get");
      if (typeof uid !== "string") return uid;
      let json: string | null;
      try {
        json = await port.get(artifactId);
      } catch (error) {
        if (error instanceof SyncNotConfigured) return notConfigured("get");
        return unavailable("get");
      }
      if (json === null) {
        return err(
          makeError({
            class: "not_found",
            code: "store.file_missing",
            userMessage: "The cloud file is missing.",
            operatorDetail: `createSyncStore: get of a missing document ${artifactId}`,
            retryable: false,
          }),
        );
      }
      return ok(new TextEncoder().encode(json));
    },
    async remove(artifactId) {
      const uid = await principal("remove");
      if (typeof uid !== "string") return uid;
      try {
        await port.remove(artifactId);
      } catch (error) {
        if (error instanceof SyncNotConfigured) return notConfigured("remove");
        return unavailable("remove");
      }
      return ok({ removed: true });
    },
  };
}
