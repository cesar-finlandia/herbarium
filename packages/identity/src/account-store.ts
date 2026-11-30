import type { IdentityStore } from "./store.js";

export type DocKind = "user" | "challenge" | "session" | "reset";

export interface UserDoc {
  email: string;
  principalId: string;
  tenantId: string;
  passwordHash: string | null;
  createdAt: string;
}

export interface ChallengeDoc {
  challengeId: string;
  purpose: "signin" | "signup" | "email-old" | "email-new";
  email: string;
  deviceLabel: string;
  codeHash: string;
  createdAt: string;
  expiresAt: string;
  attempts: number;
  pairId: string | null;
  newEmail: string | null;
  decoy: boolean;
}

export interface SessionDoc {
  tokenHash: string;
  deviceId: string;
  tenantId: string;
  label: string;
  createdAt: string;
  lastActiveAt: string;
  lastSyncAt: string | null;
  pendingCount: number;
  stepUpUntil: string | null;
  revokedAt: string | null;
}

export interface ResetDoc {
  email: string;
  createdAt: string;
  expiresAt: string;
}

export interface AccountDocs {
  put(kind: DocKind, id: string, owner: string, body: unknown): Promise<void>;
  get<T>(kind: DocKind, id: string): Promise<T | null>;
  remove(kind: DocKind, id: string): Promise<void>;
  listByOwner<T>(kind: DocKind, owner: string): Promise<T[]>;
}

const PUT_SQL =
  "INSERT INTO identity.acct_docs (kind, id, owner, body) VALUES ($1, $2, $3, $4) ON CONFLICT (kind, id) DO UPDATE SET owner = EXCLUDED.owner, body = EXCLUDED.body";
const GET_SQL = "SELECT body FROM identity.acct_docs WHERE kind = $1 AND id = $2";
const REMOVE_SQL = "DELETE FROM identity.acct_docs WHERE kind = $1 AND id = $2";
const LIST_SQL = "SELECT body FROM identity.acct_docs WHERE kind = $1 AND owner = $2 ORDER BY id";

export function createAccountDocs(store: IdentityStore): AccountDocs {
  return {
    put: async (kind, id, owner, body) => {
      await store.query(PUT_SQL, [kind, id, owner, JSON.stringify(body)]);
    },
    get: async <T>(kind: DocKind, id: string): Promise<T | null> => {
      const rows = (await store.query(GET_SQL, [kind, id])) as { body: unknown }[];
      if (rows.length === 0) return null;
      const body = rows[0]?.body;
      if (typeof body === "string") return JSON.parse(body) as T;
      return body as T;
    },
    remove: async (kind, id) => {
      await store.query(REMOVE_SQL, [kind, id]);
    },
    listByOwner: async <T>(kind: DocKind, owner: string): Promise<T[]> => {
      const rows = (await store.query(LIST_SQL, [kind, owner])) as { body: unknown }[];
      return rows.map((row) =>
        typeof row.body === "string" ? (JSON.parse(row.body) as T) : (row.body as T),
      );
    },
  };
}
