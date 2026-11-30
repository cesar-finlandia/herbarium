// @fp/identity store — the persistence seam every `Identity` method runs through.
//
// DP-IDENTITY §5.1 specifies five real Postgres tables in schema `identity`, and every
// algorithm in §6 is written as SQL against them. `createIdentity` therefore takes a
// store: an application supplies the real `PlatformStore` (see `apps/*/src/composition.ts`),
// so a tenant, a membership, an API key or an impersonation grant survives a restart and
// is visible to all three processes.
//
// `createMemoryIdentityStore` is the fallback for a composition with no database — unit
// tests and the offline seed's dry run. It is a table store, not a SQL engine: it answers
// exactly the statements `@fp/identity` issues and throws on anything else, so a new query
// cannot silently return an empty result.
import type { Clock, Result } from '@fp/kernel';
import { ok, err, makeError } from '@fp/kernel';

export interface IdentityStore {
  query(sql: string, params: unknown[]): Promise<unknown[]>;
  /**
   * Runs `fn` inside one database transaction when the backing store has one.
   *
   * `provisionTenant` inserts a tenant, a principal and the owner membership; a partial
   * apply would leave a tenant with no owner, which the plan forbids (§5.1.3). A pooled
   * `BEGIN`/`COMMIT` pair issued as separate `query` calls can land on different
   * connections, so a store that can do better exposes `tx`.
   */
  tx?<T>(fn: (store: IdentityStore) => Promise<T>): Promise<T>;
}

type Row = Record<string, unknown>;

/**
 * The shape `@fp/data`'s `PlatformStore` already has: a query that answers with a `Result`
 * and a transaction that threads a child store through a callback.
 */
export interface ResultQueryStore {
  query<T>(sql: string, params: unknown[]): Promise<Result<T[]>>;
  tx?<T>(fn: (child: ResultQueryStore) => Promise<Result<T>>): Promise<Result<T>>;
}

/**
 * Adapts the platform store to the identity store.
 *
 * `resolve` is a function rather than a value because a composition builds identity before
 * the data layer (the data layer takes identity as a dependency), so the store arrives a
 * few statements later. Until it does — or if it fails to build — every identity call
 * fails loudly with `identity.db_unavailable` rather than quietly answering from nowhere.
 */
export function createIdentityStoreFrom(resolve: () => ResultQueryStore | null): IdentityStore {
  const unwrap = <T>(result: Result<T[]>): T[] => {
    if (result.status === 'error') {
      throw new Error(result.error.operatorDetail ?? result.error.userMessage ?? 'identity store query failed');
    }
    return result.value;
  };

  const over = (backing: ResultQueryStore): IdentityStore => ({
    query: async (sql: string, params: unknown[]) => unwrap(await backing.query<Record<string, unknown>>(sql, params)),
  });

  const store: IdentityStore = {
    async query(sql: string, params: unknown[]): Promise<unknown[]> {
      const backing = resolve();
      if (backing === null) throw new Error('identity store is not available: the data layer has not been built');
      return unwrap(await backing.query<Record<string, unknown>>(sql, params));
    },
    async tx<T>(fn: (s: IdentityStore) => Promise<T>): Promise<T> {
      const backing = resolve();
      if (backing === null) throw new Error('identity store is not available: the data layer has not been built');
      if (backing.tx === undefined) return fn(store);
      let thrown: unknown;
      let captured = false;
      const res = await backing.tx<T>(async (child) => {
        try {
          return ok(await fn(over(child)));
        } catch (e) {
          // Roll the transaction back, then re-throw the original cause outside it so the
          // caller sees why it failed rather than a generic transaction error.
          thrown = e;
          captured = true;
          return err(
            makeError({
              class: 'internal',
              code: 'identity.transaction_rolled_back',
              userMessage: 'Service temporarily unavailable.',
              operatorDetail: 'identity transaction rolled back: ' + String(e),
              retryable: true,
            }),
          );
        }
      });
      if (captured) throw thrown;
      if (res.status === 'error') {
        throw new Error(res.error.operatorDetail ?? res.error.userMessage ?? 'identity store transaction failed');
      }
      return res.value;
    },
  };
  return store;
}

const norm = (sql: string): string => sql.trim().replace(/\s+/g, ' ');

/** In-memory implementation of exactly the statement set `@fp/identity` issues. */
export function createMemoryIdentityStore(clock: Clock): IdentityStore {
  const tenants = new Map<string, Row>();
  const principals = new Map<string, Row>();
  const memberships = new Map<string, Row>();
  const apiKeys = new Map<string, Row>();
  const grants = new Map<string, Row>();
  const magicLinks = new Map<string, Row>();
  const acctDocs = new Map<string, { kind: string; id: string; owner: string; body: string }>();

  principals.set('svc_identity', {
    principal_id: 'svc_identity',
    kind: 'service',
    display_name: 'svc_identity',
    email: null,
    auth_method: 'api_key',
    status: 'active',
    external_id: 'svc_identity',
    session_epoch: 1,
    created_at: clock.now().toISOString(),
  });

  const str = (v: unknown): string => String(v);

  async function query(sql: string, params: unknown[]): Promise<unknown[]> {
    const s = norm(sql);
    const p = params;

    if (s === 'BEGIN' || s === 'COMMIT' || s === 'ROLLBACK') return [];

    // ---- tenants -----------------------------------------------------------------
    if (s === "INSERT INTO identity.tenants (tenant_id, kind, name, status, deletion_state, residency, created_at) VALUES ($1,'internal',$2,'active','none','unspecified',$3)") {
      const tid = str(p[0]);
      if (!tenants.has(tid)) {
        tenants.set(tid, {
          tenant_id: tid, kind: 'internal', name: str(p[1]), status: 'active',
          deletion_state: 'none', residency: 'unspecified', created_at: str(p[2]),
        });
      }
      return [];
    }
    if (s.startsWith('INSERT INTO identity.tenants')) {
      if (s.includes("'visitor'") && s.includes("'Visitor '")) {
        const tid = str(p[0]);
        if (!tenants.has(tid)) {
          tenants.set(tid, {
            tenant_id: tid, kind: 'visitor', name: 'Visitor ' + tid, status: 'active',
            deletion_state: 'none', residency: 'unspecified', created_at: clock.now().toISOString(),
          });
        }
        return [];
      }
      const tid = str(p[0]);
      tenants.set(tid, {
        tenant_id: tid, kind: str(p[1]), name: str(p[2]), status: 'active',
        deletion_state: 'none', residency: str(p[3]), created_at: str(p[4]),
      });
      return [];
    }
    if (s.startsWith('SELECT status FROM identity.tenants')) {
      const row = tenants.get(str(p[0]));
      return row === undefined ? [] : [{ status: row.status }];
    }
    if (s === "SELECT tenant_id FROM identity.tenants WHERE kind='internal'") {
      return [...tenants.values()].filter((r) => r.kind === 'internal').map((r) => ({ tenant_id: r.tenant_id }));
    }
    if (s.startsWith('SELECT * FROM identity.tenants WHERE tenant_id')) {
      const row = tenants.get(str(p[0]));
      return row === undefined ? [] : [row];
    }

    // ---- principals --------------------------------------------------------------
    if (s === "INSERT INTO identity.principals (principal_id, kind, display_name, email, auth_method, status, external_id) VALUES ($1,'user',$2,$3,$4,'active',$1)") {
      const pid = str(p[0]);
      principals.set(pid, {
        principal_id: pid, kind: 'user', display_name: str(p[1]), email: str(p[2]),
        auth_method: str(p[3]), status: 'active', external_id: pid, session_epoch: 1,
        created_at: clock.now().toISOString(),
      });
      return [];
    }
    if (s === "SELECT * FROM identity.principals WHERE email = $1 AND kind = 'user'") {
      const email = str(p[0]).toLowerCase();
      const row = [...principals.values()].find((r) => str(r.email ?? '').toLowerCase() === email && r.kind === 'user');
      return row === undefined ? [] : [row];
    }
    if (s.startsWith('INSERT INTO identity.principals')) {
      const pid = str(p[0]);
      if (s.includes("'visitor'")) {
        principals.set(pid, {
          principal_id: pid, kind: 'visitor', display_name: 'Visitor', email: str(p[1]),
          auth_method: 'anonymous', status: 'active', external_id: pid, session_epoch: 1,
          created_at: clock.now().toISOString(),
        });
        return [];
      }
      principals.set(pid, {
        principal_id: pid, kind: 'user', display_name: str(p[1]), email: str(p[2]),
        auth_method: 'passwordless', status: 'active', external_id: pid, session_epoch: 1,
        created_at: clock.now().toISOString(),
      });
      return [];
    }
    if (s.startsWith('SELECT * FROM identity.principals WHERE principal_id = $1 OR external_id = $1')) {
      const id = str(p[0]);
      const row = principals.get(id) ?? [...principals.values()].find((r) => r.external_id === id);
      return row === undefined ? [] : [row];
    }
    if (s.startsWith('SELECT * FROM identity.principals WHERE principal_id')) {
      const row = principals.get(str(p[0]));
      return row === undefined ? [] : [row];
    }
    if (s.startsWith('SELECT principal_id FROM identity.principals WHERE email')) {
      const email = str(p[0]).toLowerCase();
      const onlyUsers = s.includes("kind = 'user'") || s.includes("kind='user'");
      const row = [...principals.values()].find(
        (r) => str(r.email ?? '').toLowerCase() === email && (!onlyUsers || r.kind === 'user'),
      );
      return row === undefined ? [] : [{ principal_id: row.principal_id }];
    }
    if (s.startsWith('SELECT * FROM identity.principals WHERE email')) {
      const email = str(p[0]).toLowerCase();
      const row = [...principals.values()].find((r) => str(r.email ?? '').toLowerCase() === email);
      return row === undefined ? [] : [row];
    }
    if (s === "UPDATE identity.principals SET email = NULL, display_name = 'Deleted account', status = 'suspended', session_epoch = session_epoch + 1 WHERE principal_id = $1 RETURNING principal_id") {
      const row = principals.get(str(p[0]));
      if (row === undefined) return [];
      row.email = null;
      row.display_name = 'Deleted account';
      row.status = 'suspended';
      row.session_epoch = Number(row.session_epoch ?? 1) + 1;
      return [{ principal_id: row.principal_id }];
    }
    if (s.startsWith('UPDATE identity.principals SET session_epoch = session_epoch + 1')) {
      const row = principals.get(str(p[0]));
      if (row === undefined) return [];
      row.session_epoch = Number(row.session_epoch ?? 1) + 1;
      return [{ principal_id: row.principal_id, session_epoch: row.session_epoch }];
    }
    if (s.startsWith('UPDATE identity.principals SET status')) {
      const row = principals.get(str(p[1]));
      if (row === undefined) return [];
      row.status = str(p[0]);
      return [{ principal_id: row.principal_id }];
    }

    // ---- memberships -------------------------------------------------------------
    if (s.startsWith('INSERT INTO identity.memberships')) {
      const pid = str(p[0]);
      const tid = str(p[1]);
      const key = pid + '|' + tid;
      let role: string;
      let grantedBy: string;
      let grantedAt: string;
      if (s.includes("'owner'")) { role = 'owner'; grantedBy = pid; grantedAt = str(p[2]); }
      else if (s.includes("'viewer'")) { role = 'viewer'; grantedBy = pid; grantedAt = str(p[2]); }
      else { role = str(p[2]); grantedBy = str(p[3]); grantedAt = str(p[4]); }
      if (s.includes('ON CONFLICT DO NOTHING') && memberships.has(key)) return [];
      memberships.set(key, { principal_id: pid, tenant_id: tid, role, granted_by: grantedBy, granted_at: grantedAt });
      return [];
    }
    if (s.startsWith('SELECT role FROM identity.memberships WHERE principal_id = $1 AND tenant_id IN')) {
      const pid = str(p[0]);
      return [...memberships.values()]
        .filter((r) => r.principal_id === pid && tenants.get(str(r.tenant_id))?.kind === 'internal')
        .map((r) => ({ role: r.role }));
    }
    if (s.startsWith('SELECT role FROM identity.memberships')) {
      const row = memberships.get(str(p[0]) + '|' + str(p[1]));
      return row === undefined ? [] : [{ role: row.role }];
    }
    if (s.startsWith('SELECT * FROM identity.memberships WHERE tenant_id')) {
      const tid = str(p[0]);
      return [...memberships.values()]
        .filter((r) => r.tenant_id === tid)
        .sort((a, b) => str(a.granted_at).localeCompare(str(b.granted_at)));
    }
    if (s.startsWith('SELECT * FROM identity.memberships WHERE principal_id')) {
      if (s.includes('AND tenant_id')) {
        const row = memberships.get(str(p[0]) + '|' + str(p[1]));
        return row === undefined ? [] : [row];
      }
      const pid = str(p[0]);
      return [...memberships.values()]
        .filter((r) => r.principal_id === pid)
        .sort((a, b) => str(a.granted_at).localeCompare(str(b.granted_at)));
    }
    if (s.startsWith('SELECT COUNT(*) FROM identity.memberships')) {
      const tid = str(p[0]);
      const role = s.includes("'owner'") ? 'owner' : str(p[1]);
      const n = [...memberships.values()].filter((r) => r.tenant_id === tid && r.role === role).length;
      return [{ count: n }];
    }
    if (s.startsWith('UPDATE identity.memberships SET role')) {
      const row = memberships.get(str(p[0]) + '|' + str(p[1]));
      if (row === undefined) return [];
      row.role = str(p[2]);
      row.granted_by = str(p[3]);
      row.granted_at = str(p[4]);
      return [{ principal_id: row.principal_id }];
    }
    if (s === 'DELETE FROM identity.memberships WHERE principal_id = $1') {
      const pid = str(p[0]);
      for (const [key, r] of [...memberships.entries()]) {
        if (r.principal_id === pid) memberships.delete(key);
      }
      return [];
    }
    if (s.startsWith('DELETE FROM identity.memberships')) {
      const key = str(p[0]) + '|' + str(p[1]);
      const row = memberships.get(key);
      if (row === undefined) return [];
      memberships.delete(key);
      return [{ principal_id: row.principal_id }];
    }

    // ---- api keys ----------------------------------------------------------------
    if (s.startsWith('INSERT INTO identity.api_keys')) {
      apiKeys.set(str(p[0]), {
        prefix: str(p[0]), tenant_id: str(p[1]), hashed_secret: str(p[2]),
        scopes: Array.isArray(p[3]) ? (p[3] as string[]) : [], created_by: str(p[4]),
        created_at: clock.now().toISOString(), last_used_at: null, revoked_at: null,
      });
      return [];
    }
    if (s.startsWith('SELECT 1 FROM identity.api_keys')) {
      return apiKeys.has(str(p[0])) ? [{ '?column?': 1 }] : [];
    }
    if (s.startsWith('SELECT * FROM identity.api_keys WHERE prefix')) {
      const row = apiKeys.get(str(p[0]));
      return row === undefined ? [] : [row];
    }
    if (s.startsWith('SELECT prefix, tenant_id, hashed_secret, scopes, created_at, last_used_at, revoked_at FROM identity.api_keys')) {
      const tid = str(p[0]);
      return [...apiKeys.values()]
        .filter((r) => r.tenant_id === tid)
        .sort((a, b) => str(b.created_at).localeCompare(str(a.created_at)));
    }
    if (s.startsWith('UPDATE identity.api_keys SET revoked_at')) {
      const row = apiKeys.get(str(p[0]));
      if (row === undefined || row.revoked_at !== null) return [];
      row.revoked_at = str(p[1]);
      return [{ prefix: row.prefix }];
    }
    if (s.startsWith('UPDATE identity.api_keys SET last_used_at')) {
      const row = apiKeys.get(str(p[0]));
      if (row !== undefined) row.last_used_at = str(p[1]);
      return [];
    }

    // ---- impersonation grants ------------------------------------------------------
    if (s.startsWith('INSERT INTO identity.impersonation_grants')) {
      grants.set(str(p[0]), {
        grant_id: str(p[0]), operator_id: str(p[1]), tenant_id: str(p[2]),
        expires_at: str(p[3]), forbidden_actions: Array.isArray(p[4]) ? p[4] : [],
        created_at: clock.now().toISOString(), ended_at: null,
      });
      return [];
    }
    if (s.startsWith('UPDATE identity.impersonation_grants SET ended_at')) {
      const row = grants.get(str(p[0]));
      if (row === undefined || row.ended_at !== null) return [];
      row.ended_at = str(p[1]);
      return [{ grant_id: row.grant_id }];
    }
    if (s.startsWith('SELECT 1 FROM identity.impersonation_grants')) {
      return grants.has(str(p[0])) ? [{ '?column?': 1 }] : [];
    }
    if (s.startsWith('SELECT * FROM identity.impersonation_grants')) {
      const row = grants.get(str(p[0]));
      return row === undefined ? [] : [row];
    }

    // ---- magic links ---------------------------------------------------------------
    if (s.startsWith('INSERT INTO identity.magic_links')) {
      magicLinks.set(str(p[0]), {
        token_hash: str(p[0]), principal_id: str(p[1]), email: str(p[2]), purpose: str(p[3]),
        expires_at: str(p[4]), created_at: clock.now().toISOString(), consumed_at: null,
      });
      return [];
    }
    if (s.startsWith('UPDATE identity.magic_links SET consumed_at')) {
      const row = magicLinks.get(str(p[0]));
      if (row === undefined || row.consumed_at !== null) return [];
      row.consumed_at = str(p[1]);
      return [row];
    }
    if (s.startsWith('SELECT * FROM identity.magic_links')) {
      const row = magicLinks.get(str(p[0]));
      return row === undefined ? [] : [row];
    }
    if (s.startsWith('INSERT INTO identity.acct_docs')) {
      acctDocs.set(str(p[0]) + '|' + str(p[1]), { kind: str(p[0]), id: str(p[1]), owner: str(p[2]), body: String(p[3]) });
      return [];
    }
    if (s === 'SELECT body FROM identity.acct_docs WHERE kind = $1 AND id = $2') {
      const row = acctDocs.get(str(p[0]) + '|' + str(p[1]));
      return row === undefined ? [] : [{ body: row.body }];
    }
    if (s.startsWith('DELETE FROM identity.acct_docs')) {
      acctDocs.delete(str(p[0]) + '|' + str(p[1]));
      return [];
    }
    if (s === 'SELECT body FROM identity.acct_docs WHERE kind = $1 AND owner = $2 ORDER BY id') {
      return [...acctDocs.values()]
        .filter((r) => r.kind === str(p[0]) && r.owner === str(p[1]))
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
        .map((r) => ({ body: r.body }));
    }
    if (s === 'UPDATE identity.principals SET email = $2 WHERE principal_id = $1') {
      const row = principals.get(str(p[0]));
      if (row !== undefined) row.email = str(p[1]);
      return [];
    }

    throw new Error('createMemoryIdentityStore: unsupported statement: ' + s);
  }

  const store: IdentityStore = {
    query,
    // The memory store is single-threaded and every statement applies immediately, so a
    // transaction is the callback itself; a throw propagates to the caller unchanged.
    async tx<T>(fn: (s: IdentityStore) => Promise<T>): Promise<T> {
      return fn(store);
    },
  };
  return store;
}
