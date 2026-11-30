// @fp/identity authenticate — Alg-03 and Alg-04
import { makeError, ok, err } from '@fp/kernel';
import type { Result, Clock, TenantId } from '@fp/kernel';
import type { IdentityProviderAdapter } from './provider.js';
import { principalSchema } from './model.js';
import type { Principal, Tenant } from './model.js';
import { createHash, timingSafeEqual } from 'node:crypto';

const API_KEY_REGEX = /^fp_[a-z0-9]{8}_[A-Za-z0-9]{32}$/;

function mapMethod(method: string): Principal['authMethod'] {
  switch (method) {
    case 'password':
      return 'password';
    case 'magic_link':
    case 'passwordless':
      return 'passwordless';
    case 'oauth_google':
    case 'oauth_github':
    case 'social':
      return 'social';
    case 'api_key':
      return 'api_key';
    case 'anonymous':
      return 'anonymous';
    default: {
      console.warn('unknown method ' + method);
      return 'passwordless';
    }
  }
}

export async function authenticateSession(
  token: string,
  deps: { provider: IdentityProviderAdapter; queryPrincipal: (id: string) => Promise<any | null> },
): Promise<Result<Principal>> {
  try {
    const verified = await deps.provider.verifySession(token);
    if (verified.status === 'error') {
      return verified as unknown as Result<Principal>;
    }
    if (verified.status === 'degraded') {
      return err(
        makeError({
          class: 'internal',
          code: 'identity.verify_degraded',
          userMessage: 'Session not recognised. Please sign in again.',
          operatorDetail: 'authenticateSession: provider degraded',
          retryable: false,
        }),
      );
    }
    const externalId = verified.value.externalId;
    let row: any;
    try {
      row = await deps.queryPrincipal(externalId);
    } catch (e) {
      return err(
        makeError({
          class: 'internal',
          code: 'identity.db_unavailable',
          userMessage: 'Session not recognised. Please sign in again.',
          operatorDetail: 'authenticateSession: queryPrincipal threw ' + String(e),
          retryable: false,
        }),
      );
    }
    if (!row) {
      return err(
        makeError({
          class: 'authorization',
          code: 'identity.principal_not_found',
          userMessage: 'Session not recognised. Please sign in again.',
          operatorDetail: 'authenticateSession: no principal for externalId ' + externalId,
          retryable: false,
        }),
      );
    }
    const mapped = mapMethod(String(verified.value.method ?? ''));
    const principalCandidate: Principal = {
      principalId: (row.principal_id ?? row.principalId) as Principal['principalId'],
      kind: row.kind,
      displayName: row.display_name ?? row.displayName,
      email: row.email ?? undefined,
      authMethod: mapped,
      status: row.status,
    };
    const parsed = principalSchema.safeParse(principalCandidate);
    if (!parsed.success) {
      const detail = parsed.error.issues.map((i) => i.path.join('.') + ': ' + i.message).join('\n');
      return err(
        makeError({
          class: 'internal',
          code: 'identity.principal_schema_violation',
          userMessage: 'Session not recognised. Please sign in again.',
          operatorDetail: detail,
          retryable: false,
        }),
      );
    }
    const principal = parsed.data as Principal;
    if (principal.status === 'suspended') {
      return err(
        makeError({
          class: 'authorization',
          code: 'identity.principal_suspended',
          userMessage: 'Account suspended. Contact support.',
          operatorDetail: 'authenticateSession: principal ' + principal.principalId + ' suspended',
          retryable: false,
        }),
      );
    }
    return ok(principal);
  } catch (e) {
    return err(
      makeError({
        class: 'internal',
        code: 'identity.authenticate_session_failed',
        userMessage: 'Session not recognised. Please sign in again.',
        operatorDetail: 'authenticateSession: unexpected ' + String(e),
        retryable: false,
      }),
    );
  }
}

export async function authenticateApiKey(
  key: string,
  deps: {
    queryKey: (prefix: string) => Promise<any | null>;
    queryTenant: (id: TenantId) => Promise<Tenant | null>;
    clock: Clock;
    updateLastUsed?: (prefix: string, nowIso: string) => Promise<void>;
  },
): Promise<Result<{ principal: Principal; tenant: Tenant }>> {
  try {
    if (!API_KEY_REGEX.test(key)) {
      return err(
        makeError({
          class: 'authorization',
          code: 'identity.invalid_api_key',
          userMessage: 'Invalid API key format.',
          operatorDetail: 'authenticateApiKey: format violation for key length ' + key.length,
          retryable: false,
        }),
      );
    }
    const parts = key.split('_');
    const prefix = parts[1]!;
    const secret = parts[2]!;
    if (prefix.length !== 8 || secret.length !== 32) {
      return err(
        makeError({
          class: 'authorization',
          code: 'identity.invalid_api_key',
          userMessage: 'Invalid API key format.',
          operatorDetail: 'authenticateApiKey: format violation for key length ' + key.length,
          retryable: false,
        }),
      );
    }
    let row: any;
    try {
      row = await deps.queryKey(prefix);
    } catch (e) {
      return err(
        makeError({
          class: 'internal',
          code: 'identity.db_unavailable',
          userMessage: 'API key not recognised.',
          operatorDetail: 'authenticateApiKey: queryKey threw ' + String(e),
          retryable: false,
        }),
      );
    }
    if (!row) {
      return err(
        makeError({
          class: 'authorization',
          code: 'identity.api_key_not_found',
          userMessage: 'API key not recognised.',
          operatorDetail: 'authenticateApiKey: prefix ' + prefix + ' not found',
          retryable: false,
        }),
      );
    }
    const revokedAt = row.revoked_at ?? row.revokedAt ?? null;
    if (revokedAt !== null && revokedAt !== undefined) {
      return err(
        makeError({
          class: 'authorization',
          code: 'identity.api_key_revoked',
          userMessage: 'API key has been revoked.',
          operatorDetail: 'authenticateApiKey: prefix ' + prefix + ' revokedAt ' + String(revokedAt),
          retryable: false,
        }),
      );
    }
    const storedHashed = row.hashed_secret ?? row.hashedSecret;
    const hashedSecret = createHash('sha256').update(secret, 'utf8').digest('hex');
    let equal = false;
    try {
      const a = Buffer.from(hashedSecret, 'hex');
      const b = Buffer.from(String(storedHashed), 'hex');
      if (a.length === b.length) {
        equal = timingSafeEqual(a, b);
      } else {
        equal = false;
      }
    } catch {
      equal = false;
    }
    if (!equal) {
      return err(
        makeError({
          class: 'authorization',
          code: 'identity.api_key_mismatch',
          userMessage: 'API key not recognised.',
          operatorDetail: 'authenticateApiKey: secret mismatch for prefix ' + prefix,
          retryable: false,
        }),
      );
    }
    if (deps.updateLastUsed) {
      try {
        await deps.updateLastUsed(prefix, deps.clock.now().toISOString());
      } catch (e) {
        console.warn('authenticateApiKey updateLastUsed failed ' + String(e));
      }
    }
    const tenantIdRaw = row.tenant_id ?? row.tenantId;
    let tenant: Tenant | null;
    try {
      tenant = await deps.queryTenant(tenantIdRaw as TenantId);
    } catch (e) {
      return err(
        makeError({
          class: 'internal',
          code: 'identity.db_unavailable',
          userMessage: 'API key not recognised.',
          operatorDetail: 'authenticateApiKey: queryTenant threw ' + String(e),
          retryable: false,
        }),
      );
    }
    if (!tenant) {
      return err(
        makeError({
          class: 'internal',
          code: 'identity.tenant_missing_for_key',
          userMessage: 'API key not recognised.',
          operatorDetail: 'authenticateApiKey: tenant missing for prefix ' + prefix,
          retryable: false,
        }),
      );
    }
    if (tenant.status !== 'active' && tenant.status !== 'past_due') {
      return err(
        makeError({
          class: 'authorization',
          code: 'identity.tenant_suspended',
          userMessage: 'Tenant is suspended.',
          operatorDetail: 'authenticateApiKey: tenant ' + tenant.tenantId + ' status ' + tenant.status,
          retryable: false,
        }),
      );
    }
    const principal: Principal = {
      principalId: ('ak_' + prefix) as Principal['principalId'],
      kind: 'api_key',
      displayName: 'API key ' + prefix,
      authMethod: 'api_key',
      status: 'active',
    };
    return ok({ principal, tenant });
  } catch (e) {
    return err(
      makeError({
        class: 'internal',
        code: 'identity.authenticate_api_key_failed',
        userMessage: 'API key not recognised.',
        operatorDetail: 'authenticateApiKey: unexpected ' + String(e),
        retryable: false,
      }),
    );
  }
}
