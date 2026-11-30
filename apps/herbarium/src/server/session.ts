// apps/herbarium/src/server/session.ts — the platform session for the herbarium routes.
//
// The platform sign-in is the only way in: the session lives in its HttpOnly cookie
// (`fpl_sid`, first-party through the starter's `/v1/*` proxy). The routes resolve it by
// forwarding the cookie to the platform API's `GET /v1/auth/me`, which answers the
// principal and their memberships. The tenant follows the platform rule: the tenant named
// by `X-Tenant-Id` when the caller is a member of it, otherwise the first owner membership
// (order 015 §2), falling back to the first membership only when there is no owner.
export interface PlatformMembership {
  tenantId: string;
  role: string;
}

export interface PlatformSession {
  principalId: string;
  tenantId: string;
  memberships: PlatformMembership[];
  requested: string | null;
  email: string;
  displayName: string;
}

const SESSION_COOKIE = /(?:^|;\s*)(?:__Host-fpl_sid|fpl_sid)=([^;\s]+)/;

interface MeResponse {
  principal?: { principalId?: string; email?: string; displayName?: string };
  memberships?: { tenant?: { tenantId?: string }; role?: string }[];
}

export async function resolvePlatformSession(req: Request, apiOrigin?: string): Promise<PlatformSession | null> {
  const cookie = req.headers.get("cookie") ?? "";
  const match = SESSION_COOKIE.exec(cookie);
  if (!match?.[1]) return null;
  let token = match[1];
  try {
    token = decodeURIComponent(token);
  } catch {
    token = match[1];
  }
  const origin = apiOrigin ?? process.env.FP_API_ORIGIN ?? "http://127.0.0.1:4101";
  let response: Response;
  try {
    response = await fetch(`${origin}/v1/auth/me`, { headers: { cookie: `fpl_sid=${token}` } });
  } catch {
    return null;
  }
  if (!response.ok) return null;
  const body = (await response.json()) as MeResponse;
  const principalId = body.principal?.principalId;
  const memberships: PlatformMembership[] = (body.memberships ?? []).flatMap((entry) => {
    if (entry.tenant?.tenantId === undefined || entry.role === undefined) return [];
    return [{ tenantId: entry.tenant.tenantId, role: entry.role }];
  });
  const first = memberships[0];
  if (principalId === undefined || first === undefined) return null;
  const requested = req.headers.get("x-tenant-id");
  const email = body.principal?.email ?? "";
  const displayName = body.principal?.displayName ?? email;
  if (requested !== null && memberships.some((entry) => entry.tenantId === requested)) {
    return { principalId, tenantId: requested, memberships, requested, email, displayName };
  }
  // Without a membership of the requested account the caller keeps their own
  // tenant — the first owner membership wins, and only when there is none does
  // the first membership win. The requested account travels along for the gate.
  const own = memberships.find((entry) => entry.role === "owner") ?? first;
  return { principalId, tenantId: own.tenantId, memberships, requested, email, displayName };
}
