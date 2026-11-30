// @fp/identity provider — IdentityProviderAdapter and the local driver (IDN-02, IDN-N2)
//
// The adapter is the only seam a managed provider (WorkOS, Auth0, …) has to satisfy
// (IDN-09); no consumer imports a provider SDK (IDN-N1). The local driver implements the
// same seam against the platform's own `identity.*` tables so the whole product is usable
// offline with no account anywhere (`PGOV-SOLO-04`, `NFR-OFFLINE-01`).
import { makeError } from '@fp/kernel';
import { ok, err } from '@fp/kernel';
import type { Result } from '@fp/kernel';
import type { Clock, IdGenerator } from '@fp/kernel';
import { systemClock, ulidGenerator } from '@fp/kernel';
import { createHash, randomBytes } from 'node:crypto';
import type { IdentityStore } from './store.js';
import { createMemoryIdentityStore } from './store.js';

export interface SessionToken {
  token: string;
  expiresAt: string;
}

export interface IdentityProviderAdapter {
  verifySession(token: string): Promise<Result<{ externalId: string; email: string; method: string }>>;
  createUser(email: string): Promise<Result<{ externalId: string }>>;
  /** `purpose` is optional so a managed adapter may ignore it (DP-IDENTITY §5.2.10). */
  sendMagicLink(email: string, purpose?: 'signup' | 'signin' | 'reset'): Promise<Result<void>>;
  /**
   * Turns a delivered magic link into a session — the step that completes sign-up,
   * sign-in, email verification and password-less reset in a browser (`IDN-02`).
   *
   * A managed provider performs this on its own hosted page and hands the application a
   * session token; the local driver does it here. Optional on the interface so an adapter
   * that only ever verifies externally-minted sessions stays valid.
   */
  consumeMagicLink?(token: string): Promise<Result<{ externalId: string; email: string; session: SessionToken }>>;
  /** Invalidates every outstanding session of a principal (sign out everywhere / reset). */
  revokeSessions?(externalId: string): Promise<Result<void>>;
  /** Mints a session for an already-authenticated principal. */
  issueSession?(externalId: string): Promise<Result<SessionToken>>;
}

/** What the local driver needs in order to deliver a magic link to a human. */
export interface MagicLinkDelivery {
  /** Where the verification link points; the sign-in page lives at `<baseUrl>/signin/verify`. */
  appBaseUrl: string;
  send(msg: { to: string; subject: string; html: string; text: string }): Promise<unknown>;
}

export interface LocalIdentityProviderDeps {
  clock: Clock;
  ids: IdGenerator;
  store: IdentityStore;
  delivery?: MagicLinkDelivery;
  sessionTtlSeconds?: number;
  magicLinkTtlSeconds?: number;
}

const EMAIL_REGEX = /^[^@]+@[^@]+\.[^@]+$/;
const DEFAULT_SESSION_TTL_SECONDS = 86400;
const DEFAULT_MAGIC_LINK_TTL_SECONDS = 600;

function invalidToken(detail: string) {
  return makeError({
    class: 'authorization',
    code: 'identity.invalid_token',
    userMessage: 'Invalid session token.',
    operatorDetail: detail,
    retryable: false,
  });
}

function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/**
 * Session token format: `local_<principalId>_<nonce>_<sessionEpoch>_<expiryMillis>`.
 *
 * DP-IDENTITY Alg-01 writes the token as four underscore-separated parts, which only
 * parses while the principal id contains no underscore — every generated id
 * (`usr_01H…`) does. The parts are therefore read from the end, and the principal id is
 * whatever lies between the `local_` prefix and the final three fields.
 *
 * `sessionEpoch` is what makes a session revocable: a reset or a "sign out everywhere"
 * increments `identity.principals.session_epoch`, and every token minted before it stops
 * verifying on the next call — immediately, not on cache expiry.
 */
export function parseSessionToken(token: string): Result<{ principalId: string; epoch: number; expiryMillis: number }> {
  if (token.length === 0 || token.length > 512) {
    return err(
      makeError({
        class: 'validation',
        code: 'identity.invalid_token',
        userMessage: 'Invalid session token.',
        operatorDetail: 'parseSessionToken: token length ' + token.length + ' out of bounds 1..512',
        retryable: false,
      }),
    );
  }
  const parts = token.split('_');
  if (parts[0] !== 'local' || parts.length < 5) return err(invalidToken('parseSessionToken: malformed token prefix'));
  const expiryMillis = Number(parts[parts.length - 1]);
  const epoch = Number(parts[parts.length - 2]);
  const principalId = parts.slice(1, parts.length - 3).join('_');
  if (!Number.isFinite(expiryMillis) || !Number.isFinite(epoch) || principalId.length === 0) {
    return err(invalidToken('parseSessionToken: non-numeric expiry or epoch'));
  }
  return ok({ principalId, epoch, expiryMillis });
}

export function makeLocalIdentityProvider(
  clockOrDeps: Clock | LocalIdentityProviderDeps,
  maybeIds?: IdGenerator,
  maybeStore?: IdentityStore,
): IdentityProviderAdapter {
  const deps: LocalIdentityProviderDeps =
    'now' in (clockOrDeps as Clock)
      ? {
          clock: clockOrDeps as Clock,
          ids: maybeIds ?? ulidGenerator,
          store: maybeStore ?? createMemoryIdentityStore(clockOrDeps as Clock),
        }
      : (clockOrDeps as LocalIdentityProviderDeps);
  const clock = deps.clock;
  const ids = deps.ids;
  const store = deps.store;
  const sessionTtlSeconds = deps.sessionTtlSeconds ?? DEFAULT_SESSION_TTL_SECONDS;
  const magicLinkTtlSeconds = deps.magicLinkTtlSeconds ?? DEFAULT_MAGIC_LINK_TTL_SECONDS;

  async function principalRow(principalId: string): Promise<Record<string, unknown> | null> {
    const rows = await store.query('SELECT * FROM identity.principals WHERE principal_id = $1 OR external_id = $1', [principalId]);
    return rows.length > 0 ? (rows[0] as Record<string, unknown>) : null;
  }

  async function issueSession(externalId: string): Promise<Result<SessionToken>> {
    try {
      const row = await principalRow(externalId);
      if (row === null) {
        return err(
          makeError({
            class: 'authorization',
            code: 'identity.principal_not_found',
            userMessage: 'Session principal not found.',
            operatorDetail: 'issueSession: no principal ' + externalId,
            retryable: false,
          }),
        );
      }
      const principalId = String(row.principal_id);
      const epoch = Number(row.session_epoch ?? 1);
      const expiryMillis = clock.now().getTime() + sessionTtlSeconds * 1000;
      const nonce = randomBytes(12).toString('hex');
      return ok({
        token: 'local_' + principalId + '_' + nonce + '_' + String(epoch) + '_' + String(expiryMillis),
        expiresAt: new Date(expiryMillis).toISOString(),
      });
    } catch (e) {
      return err(
        makeError({
          class: 'internal',
          code: 'identity.db_unavailable',
          userMessage: 'Sign-in is temporarily unavailable.',
          operatorDetail: 'issueSession: ' + String(e),
          retryable: true,
        }),
      );
    }
  }

  async function verifySession(token: string): Promise<Result<{ externalId: string; email: string; method: string }>> {
    const parsed = parseSessionToken(token);
    if (parsed.status !== 'ok') return parsed as unknown as Result<{ externalId: string; email: string; method: string }>;
    const { principalId, epoch, expiryMillis } = parsed.value;
    if (clock.now().getTime() > expiryMillis) {
      return err(
        makeError({
          class: 'authorization',
          code: 'identity.session_expired',
          userMessage: 'Session expired. Please sign in again.',
          operatorDetail: 'verifySession: token expired at ' + new Date(expiryMillis).toISOString(),
          retryable: false,
        }),
      );
    }
    let row: Record<string, unknown> | null;
    try {
      row = await principalRow(principalId);
    } catch (e) {
      return err(
        makeError({
          class: 'internal',
          code: 'identity.db_unavailable',
          userMessage: 'Sign-in is temporarily unavailable.',
          operatorDetail: 'verifySession: principal lookup failed ' + String(e),
          retryable: true,
        }),
      );
    }
    if (row === null) {
      return err(
        makeError({
          class: 'authorization',
          code: 'identity.principal_not_found',
          userMessage: 'Session principal not found.',
          operatorDetail: 'verifySession: no principal ' + principalId,
          retryable: false,
        }),
      );
    }
    if (String(row.status) === 'suspended') {
      return err(
        makeError({
          class: 'authorization',
          code: 'identity.principal_suspended',
          userMessage: 'Account suspended. Contact support.',
          operatorDetail: 'verifySession: principal ' + principalId + ' suspended',
          retryable: false,
        }),
      );
    }
    if (Number(row.session_epoch ?? 1) !== epoch) {
      return err(
        makeError({
          class: 'authorization',
          code: 'identity.session_revoked',
          userMessage: 'Session ended. Please sign in again.',
          operatorDetail: 'verifySession: token epoch ' + epoch + ' != principal epoch ' + String(row.session_epoch),
          retryable: false,
        }),
      );
    }
    return ok({
      externalId: String(row.principal_id),
      email: row.email === null || row.email === undefined ? '' : String(row.email),
      method: String(row.auth_method),
    });
  }

  async function createUser(email: string): Promise<Result<{ externalId: string }>> {
    if (!EMAIL_REGEX.test(email) || email.length < 3 || email.length > 254) {
      return err(
        makeError({
          class: 'validation',
          code: 'identity.invalid_email',
          userMessage: 'Invalid email address.',
          operatorDetail: 'createUser: invalid email ' + email,
          retryable: false,
        }),
      );
    }
    try {
      const existing = await store.query("SELECT principal_id FROM identity.principals WHERE email = $1 AND kind = 'user'", [email]);
      if (existing.length > 0) {
        return ok({ externalId: String((existing[0] as Record<string, unknown>).principal_id) });
      }
      const principalId = ids.next('usr').toLowerCase();
      const displayName = (email.split('@')[0] ?? email).slice(0, 64);
      await store.query(
        "INSERT INTO identity.principals (principal_id, kind, display_name, email, auth_method, status) VALUES ($1,'user',$2,$3,'passwordless','active')",
        [principalId, displayName, email],
      );
      return ok({ externalId: principalId });
    } catch (e) {
      return err(
        makeError({
          class: 'internal',
          code: 'identity.create_user_failed',
          userMessage: 'Failed to create user.',
          operatorDetail: 'createUser: ' + String(e),
          retryable: false,
        }),
      );
    }
  }

  async function sendMagicLink(email: string, purpose: 'signup' | 'signin' | 'reset' = 'signin'): Promise<Result<void>> {
    const created = await createUser(email);
    if (created.status !== 'ok') return created as unknown as Result<void>;
    const principalId = created.value.externalId;
    const token = 'mlk_' + randomBytes(24).toString('hex');
    const expiresAt = new Date(clock.now().getTime() + magicLinkTtlSeconds * 1000).toISOString();
    try {
      await store.query(
        'INSERT INTO identity.magic_links (token_hash, principal_id, email, purpose, expires_at) VALUES ($1,$2,$3,$4,$5)',
        [hashToken(token), principalId, email, purpose, expiresAt],
      );
    } catch (e) {
      return err(
        makeError({
          class: 'internal',
          code: 'identity.magic_link_write_failed',
          userMessage: 'Could not start sign-in. Please try again.',
          operatorDetail: 'sendMagicLink: ' + String(e),
          retryable: true,
        }),
      );
    }
    if (deps.delivery !== undefined) {
      const link = deps.delivery.appBaseUrl.replace(/\/$/, '') + '/signin/verify?token=' + encodeURIComponent(token);
      const subject = purpose === 'reset' ? 'Reset your access' : 'Your sign-in link';
      try {
        await deps.delivery.send({
          to: email,
          subject,
          text: `Open this link to continue: ${link}\nIt expires in ${Math.round(magicLinkTtlSeconds / 60)} minutes.`,
          html: `<p>Open this link to continue:</p><p><a href="${link}">${link}</a></p><p>It expires in ${Math.round(magicLinkTtlSeconds / 60)} minutes.</p>`,
        });
      } catch (e) {
        return err(
          makeError({
            class: 'upstream_unavailable',
            code: 'identity.magic_link_delivery_failed',
            userMessage: 'Could not send the sign-in email. Please try again.',
            operatorDetail: 'sendMagicLink: delivery threw ' + String(e),
            retryable: true,
          }),
        );
      }
    }
    return ok(undefined);
  }

  async function consumeMagicLink(token: string): Promise<Result<{ externalId: string; email: string; session: SessionToken }>> {
    const invalid = makeError({
      class: 'authorization',
      code: 'identity.magic_link_invalid',
      userMessage: 'This sign-in link is no longer valid. Request a new one.',
      operatorDetail: 'consumeMagicLink: no unconsumed, unexpired row for presented token',
      retryable: false,
    });
    if (typeof token !== 'string' || token.length < 8 || token.length > 256) return err(invalid);
    let rows: unknown[];
    try {
      rows = await store.query(
        'UPDATE identity.magic_links SET consumed_at = $2 WHERE token_hash = $1 AND consumed_at IS NULL AND expires_at > $2 RETURNING principal_id, email, purpose',
        [hashToken(token), clock.now().toISOString()],
      );
    } catch (e) {
      return err(
        makeError({
          class: 'internal',
          code: 'identity.db_unavailable',
          userMessage: 'Sign-in is temporarily unavailable.',
          operatorDetail: 'consumeMagicLink: ' + String(e),
          retryable: true,
        }),
      );
    }
    if (rows.length === 0) return err(invalid);
    const row = rows[0] as Record<string, unknown>;
    const principalId = String(row.principal_id);
    if (String(row.purpose) === 'reset') {
      // A reset ends every other session — that is what someone asking for one wants. It
      // happens here, on proof of mailbox ownership, and not when the link was requested:
      // otherwise anybody who knows an address could sign that person out at will.
      const revoked = await revokeSessions(principalId);
      if (revoked.status !== 'ok') return revoked as unknown as Result<{ externalId: string; email: string; session: SessionToken }>;
    }
    const session = await issueSession(principalId);
    if (session.status !== 'ok') return session as unknown as Result<{ externalId: string; email: string; session: SessionToken }>;
    return ok({ externalId: principalId, email: String(row.email), session: session.value });
  }

  async function revokeSessions(externalId: string): Promise<Result<void>> {
    try {
      const rows = await store.query(
        'UPDATE identity.principals SET session_epoch = session_epoch + 1 WHERE principal_id = $1 RETURNING principal_id, session_epoch',
        [externalId],
      );
      if (rows.length === 0) {
        return err(
          makeError({
            class: 'not_found',
            code: 'identity.principal_not_found',
            userMessage: 'Account not found.',
            operatorDetail: 'revokeSessions: no principal ' + externalId,
            retryable: false,
          }),
        );
      }
      return ok(undefined);
    } catch (e) {
      return err(
        makeError({
          class: 'internal',
          code: 'identity.db_unavailable',
          userMessage: 'Sign-out is temporarily unavailable.',
          operatorDetail: 'revokeSessions: ' + String(e),
          retryable: true,
        }),
      );
    }
  }

  return {
    verifySession,
    createUser,
    sendMagicLink,
    consumeMagicLink,
    revokeSessions,
    issueSession,
  };
}

/**
 * Process-local driver with no database — used by unit tests and by any composition that
 * has not wired a store. A real deployment passes the platform store, which is what makes
 * a sign-in survive a restart.
 */
export const localIdentityProvider: IdentityProviderAdapter = makeLocalIdentityProvider({
  clock: systemClock,
  ids: ulidGenerator,
  store: createMemoryIdentityStore(systemClock),
});

/* SSO SEAM — IDN-09 enterprise SSO satisfied by provider config, only seam is IdentityProviderAdapter, managed adapter maps verifySession/createUser/sendMagicLink as described in Alg-13, no SAML XML in @fp/identity */
