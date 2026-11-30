import type { Identity } from "./index.js";
import { asPrincipalId } from "@fp/kernel";
import { createAccountDocs } from "./account-store.js";
import type { AccountDocs, ChallengeDoc, ResetDoc, SessionDoc, UserDoc } from "./account-store.js";
import {
  addSeconds,
  cleanDeviceLabel,
  emailDomain,
  isDisposableDomain,
  normalizeCode,
  normalizeEmail,
  validatePasswordLength,
} from "./account-policy.js";
import { hashPassword, randomToken, safeEqualHex, sha256Hex, verifyOrDummy } from "./account-crypto.js";

export interface DeviceSession { deviceId: string; label: string; createdAt: string; lastActiveAt: string; lastSyncAt: string | null; pendingCount: number; current: boolean }
// deviceId: id from deps.newId() made at sign-in; label: cleaned device label, 1 to 60 characters;
// createdAt, lastActiveAt, lastSyncAt: ISO 8601 UTC strings (lastSyncAt is null until the first reportDeviceSync);
// pendingCount: integer 0 to 1000000 reported by the device; current: true for the device whose token made the call.

export interface AccountAuth { signUp(email: string, deviceLabel: string): Promise<{ challengeId: string }>; requestCode(email: string, deviceLabel: string): Promise<{ challengeId: string }>; verifyCode(challengeId: string, code: string): Promise<{ sessionToken: string; deviceId: string; tenantId: string; needsPassword: boolean }>; setPassword(sessionToken: string, password: string): Promise<void>; signInWithPassword(email: string, password: string, deviceLabel: string): Promise<{ sessionToken: string; deviceId: string; tenantId: string }>; requestPasswordReset(email: string): Promise<void>; resetPassword(resetToken: string, newPassword: string): Promise<void>; resolveSession(sessionToken: string): Promise<{ tenantId: string; deviceId: string; stepUpUntil: string | null } | null>; listDevices(sessionToken: string): Promise<DeviceSession[]>; revokeDevice(sessionToken: string, deviceId: string): Promise<void>; reportDeviceSync(sessionToken: string, deviceId: string, lastSyncAt: string, pendingCount: number): Promise<void>; stepUp(sessionToken: string, proof: { password?: string; code?: string }): Promise<{ stepUpUntil: string }>; requireStepUp(sessionToken: string): Promise<void>; signOutEverywhere(sessionToken: string): Promise<void>; changeEmail(sessionToken: string, newEmail: string): Promise<{ challengeOld: string; challengeNew: string }>; confirmEmailChange(challengeOld: string, codeOld: string, challengeNew: string, codeNew: string): Promise<void> }

export interface AccountAuthDeps {
  identity: Identity;
  notifyCode: (email: string, code: string) => Promise<void>;
  now: () => Date;
  newId: () => string;
  newCode: () => string;
  limiter: {
    check(ruleId: string, key: string): Promise<{ allowed: true } | { allowed: false; retryAfterSeconds: number }>;
  };
}

export function createAccountAuth(deps: AccountAuthDeps): AccountAuth {
  const store = deps.identity.store;
  if (store === undefined) throw new Error("createAccountAuth: identity.store is missing");
  const docs: AccountDocs = createAccountDocs(store);
  const nowIso = (): string => deps.now().toISOString();

  const fail = (code: string): Error => new Error(code);

  const rateLimited = (retryAfterSeconds: number): Error => {
    const error = new Error("rate-limited") as Error & { retryAfterSeconds: number };
    error.retryAfterSeconds = retryAfterSeconds;
    return error;
  };

  const guard = async (ruleId: string, key: string): Promise<void> => {
    let r: { allowed: true } | { allowed: false; retryAfterSeconds: number };
    try {
      r = await deps.limiter.check(ruleId, key);
    } catch {
      throw rateLimited(60);
    }
    if (r.allowed === false) throw rateLimited(r.retryAfterSeconds);
  };

  const issueChallenge = async (
    purpose: ChallengeDoc["purpose"],
    email: string,
    deviceLabel: string,
    extra: { ownerEmail?: string; pairId?: string; newEmail?: string; decoy?: boolean; keepGroup?: boolean },
  ): Promise<{ challengeId: string; code: string }> => {
    const owner = extra.ownerEmail ?? email;
    if (extra.keepGroup !== true) {
      const group =
        purpose === "signin" || purpose === "signup"
          ? ["signin", "signup"]
          : ["email-old", "email-new"];
      for (const existing of await docs.listByOwner<ChallengeDoc>("challenge", owner)) {
        if (group.includes(existing.purpose)) await docs.remove("challenge", existing.challengeId);
      }
    }
    const challengeId = deps.newId();
    const code = deps.newCode();
    if (!/^\d{6}$/.test(code)) throw fail("bad-code-generator");
    const doc: ChallengeDoc = {
      challengeId,
      purpose,
      email,
      deviceLabel,
      codeHash: sha256Hex(challengeId + ":" + code),
      createdAt: nowIso(),
      expiresAt: addSeconds(deps.now(), 600),
      attempts: 0,
      pairId: extra.pairId ?? null,
      newEmail: extra.newEmail ?? null,
      decoy: extra.decoy ?? false,
    };
    await docs.put("challenge", challengeId, owner, doc);
    if (!doc.decoy) {
      try {
        await deps.notifyCode(email, code);
      } catch {
        await docs.remove("challenge", challengeId);
        throw fail("notify-failed");
      }
    }
    return { challengeId, code };
  };

  const checkCode = async (doc: ChallengeDoc, rawCode: string, owner?: string): Promise<boolean> => {
    const bucket = owner ?? doc.email;
    const now = deps.now().getTime();
    if (now >= Date.parse(doc.expiresAt)) {
      await docs.remove("challenge", doc.challengeId);
      return false;
    }
    if (doc.attempts >= 5) {
      await docs.remove("challenge", doc.challengeId);
      return false;
    }
    const attempts = doc.attempts + 1;
    await docs.put("challenge", doc.challengeId, bucket, { ...doc, attempts });
    const code = normalizeCode(rawCode);
    if (code === null || doc.decoy || !safeEqualHex(sha256Hex(doc.challengeId + ":" + code), doc.codeHash)) {
      if (attempts >= 5) await docs.remove("challenge", doc.challengeId);
      return false;
    }
    return true;
  };

  const isActive = (doc: SessionDoc): boolean => {
    const now = deps.now().getTime();
    if (doc.revokedAt !== null) return false;
    if (now >= Date.parse(doc.createdAt) + 7776000 * 1000) return false;
    if (now >= Date.parse(doc.lastActiveAt) + 2592000 * 1000) return false;
    return true;
  };

  const createSession = async (
    user: UserDoc,
    deviceLabel: string,
  ): Promise<{ sessionToken: string; deviceId: string; tenantId: string }> => {
    const existing = (await docs.listByOwner<SessionDoc>("session", user.tenantId)).filter((d) => isActive(d));
    if (existing.length >= 20) {
      const oldest = [...existing].sort((a, b) =>
        a.lastActiveAt < b.lastActiveAt ? -1 : a.lastActiveAt > b.lastActiveAt ? 1 : a.deviceId < b.deviceId ? -1 : 1,
      )[0] as SessionDoc;
      await docs.put("session", oldest.tokenHash, user.tenantId, { ...oldest, revokedAt: nowIso() });
    }
    const token = randomToken("tks_", 32);
    const deviceId = deps.newId();
    const doc: SessionDoc = {
      tokenHash: sha256Hex(token),
      deviceId,
      tenantId: user.tenantId,
      label: cleanDeviceLabel(deviceLabel),
      createdAt: nowIso(),
      lastActiveAt: nowIso(),
      lastSyncAt: null,
      pendingCount: 0,
      stepUpUntil: null,
      revokedAt: null,
    };
    await docs.put("session", doc.tokenHash, user.tenantId, doc);
    return { sessionToken: token, deviceId, tenantId: user.tenantId };
  };

  const loadSession = async (token: string): Promise<{ doc: SessionDoc } | null> => {
    if (typeof token !== "string" || token.length < 8 || token.length > 100) return null;
    const doc = await docs.get<SessionDoc>("session", sha256Hex(token));
    if (doc === null || !isActive(doc)) return null;
    const now = deps.now().getTime();
    let out = doc;
    if (now - Date.parse(doc.lastActiveAt) >= 60000) {
      out = { ...doc, lastActiveAt: nowIso() };
      await docs.put("session", doc.tokenHash, doc.tenantId, out);
    }
    if (out.stepUpUntil !== null && Date.parse(out.stepUpUntil) <= now) {
      out = { ...out, stepUpUntil: null };
    }
    return { doc: out };
  };

  const needSession = async (token: string): Promise<SessionDoc> => {
    const s = await loadSession(token);
    if (s === null) throw fail("session-ended");
    return s.doc;
  };

  const userByEmail = async (email: string): Promise<UserDoc | null> => docs.get<UserDoc>("user", email);

  const userOfTenant = async (tenantId: string): Promise<UserDoc> => {
    const rows = await docs.listByOwner<UserDoc>("user", tenantId);
    const first = rows[0];
    if (first === undefined) throw fail("session-ended");
    return first;
  };

  const revokeDoc = async (doc: SessionDoc): Promise<void> => {
    await docs.put("session", doc.tokenHash, doc.tenantId, { ...doc, revokedAt: nowIso() });
  };

  const revokeDevice = async (sessionToken: string, deviceId: string): Promise<void> => {
    const me = await needSession(sessionToken);
    const rows = await docs.listByOwner<SessionDoc>("session", me.tenantId);
    const found = rows.find((d) => d.deviceId === deviceId && isActive(d));
    if (found === undefined) throw fail("not-found");
    await revokeDoc(found);
  };

  const listDevices = async (sessionToken: string): Promise<DeviceSession[]> => {
    const me = await needSession(sessionToken);
    const rows = (await docs.listByOwner<SessionDoc>("session", me.tenantId)).filter((d) => isActive(d));
    rows.sort((a, b) =>
      a.lastActiveAt > b.lastActiveAt ? -1 : a.lastActiveAt < b.lastActiveAt ? 1 : a.deviceId < b.deviceId ? -1 : 1,
    );
    return rows.map((doc) => ({
      deviceId: doc.deviceId,
      label: doc.label,
      createdAt: doc.createdAt,
      lastActiveAt: doc.lastActiveAt,
      lastSyncAt: doc.lastSyncAt,
      pendingCount: doc.pendingCount,
      current: doc.deviceId === me.deviceId,
    }));
  };

  const reportDeviceSync = async (
    sessionToken: string,
    deviceId: string,
    lastSyncAt: string,
    pendingCount: number,
  ): Promise<void> => {
    const me = await needSession(sessionToken);
    if (deviceId !== me.deviceId) throw fail("not-found");
    if (
      Number.isNaN(Date.parse(lastSyncAt)) ||
      !Number.isInteger(pendingCount) ||
      pendingCount < 0 ||
      pendingCount > 1000000
    ) {
      throw fail("invalid-request");
    }
    await docs.put("session", me.tokenHash, me.tenantId, {
      ...me,
      lastSyncAt: new Date(Date.parse(lastSyncAt)).toISOString(),
      pendingCount,
    });
  };

  const signOutEverywhere = async (sessionToken: string): Promise<void> => {
    await requireStepUp(sessionToken);
    const me = await needSession(sessionToken);
    for (const other of await docs.listByOwner<SessionDoc>("session", me.tenantId)) {
      if (other.revokedAt === null) await revokeDoc(other);
    }
    const user = await userOfTenant(me.tenantId);
    const parsed = asPrincipalId(user.principalId);
    if (parsed.status === "ok") {
      try {
        await deps.identity.signOutEverywhere(parsed.value);
      } catch {
        /* the platform epoch move is best-effort */
      }
    }
  };

  const notImplemented = async (): Promise<never> => {
    throw new Error("not-implemented");
  };

  const setPassword = async (sessionToken: string, password: string): Promise<void> => {
    const s = await needSession(sessionToken);
    const user = await userOfTenant(s.tenantId);
    if (!validatePasswordLength(password) || password.toLowerCase() === user.email) {
      throw fail("weak-password");
    }
    const replacing = user.passwordHash !== null;
    if (replacing) await requireStepUp(sessionToken);
    await docs.put("user", user.email, user.tenantId, {
      ...user,
      passwordHash: await hashPassword(password),
    });
    if (replacing) {
      for (const other of await docs.listByOwner<SessionDoc>("session", s.tenantId)) {
        if (other.deviceId !== s.deviceId && other.revokedAt === null) await revokeDoc(other);
      }
    }
  };

  const signInWithPassword = async (
    email: string,
    password: string,
    deviceLabel: string,
  ): Promise<{ sessionToken: string; deviceId: string; tenantId: string }> => {
    const e = normalizeEmail(email);
    if (e === null || typeof password !== "string" || password.length === 0 || password.length > 200) {
      throw fail("bad-credentials");
    }
    const user = await userByEmail(e);
    const okPw = await verifyOrDummy(password, user === null ? null : user.passwordHash);
    if (user === null || !okPw) throw fail("bad-credentials");
    return createSession(user, deviceLabel);
  };

  const requestPasswordReset = async (email: string): Promise<void> => {
    const e = normalizeEmail(email);
    if (e === null) return;
    const user = await userByEmail(e);
    if (user === null) return;
    for (const existing of await docs.listByOwner<{ tokenHash: string }>("reset", e)) {
      await docs.remove("reset", existing.tokenHash);
    }
    const token = randomToken("", 32);
    const id = sha256Hex(token);
    await docs.put("reset", id, e, { email: e, createdAt: nowIso(), expiresAt: addSeconds(deps.now(), 3600), tokenHash: id });
    try {
      await deps.notifyCode(e, token);
    } catch {
      /* the failure is swallowed so the answer cannot differ */
    }
  };

  const resetPassword = async (resetToken: string, newPassword: string): Promise<void> => {
    const doc = await docs.get<ResetDoc>("reset", sha256Hex(String(resetToken)));
    if (doc === null) throw fail("invalid-reset");
    if (deps.now().getTime() >= Date.parse(doc.expiresAt)) {
      await docs.remove("reset", sha256Hex(String(resetToken)));
      throw fail("invalid-reset");
    }
    if (!validatePasswordLength(newPassword)) throw fail("weak-password");
    const user = await userByEmail(doc.email);
    if (user === null) throw fail("invalid-reset");
    await docs.put("user", user.email, user.tenantId, {
      ...user,
      passwordHash: await hashPassword(newPassword),
    });
    await docs.remove("reset", sha256Hex(String(resetToken)));
    for (const other of await docs.listByOwner<SessionDoc>("session", user.tenantId)) {
      if (other.revokedAt === null) await revokeDoc(other);
    }
  };

  const signUp = async (email: string, deviceLabel: string): Promise<{ challengeId: string }> => {
    const e = normalizeEmail(email);
    if (e === null) throw fail("invalid-email");
    if (isDisposableDomain(emailDomain(e))) await guard("auth.signup.disposable", emailDomain(e));
    const user = await userByEmail(e);
    const purpose = user === null ? "signup" : "signin";
    const { challengeId } = await issueChallenge(purpose, e, cleanDeviceLabel(deviceLabel), {});
    return { challengeId };
  };

  const requestCode = async (email: string, deviceLabel: string): Promise<{ challengeId: string }> => {
    const e = normalizeEmail(email);
    if (e === null) throw fail("invalid-email");
    if ((await userByEmail(e)) === null) throw fail("unknown-email");
    const { challengeId } = await issueChallenge("signin", e, cleanDeviceLabel(deviceLabel), {});
    return { challengeId };
  };

  const provisionAccount = async (e: string): Promise<UserDoc> => {
    const local = e.split("@")[0] ?? "";
    const name = local.slice(0, 64) === "" ? "Account" : local.slice(0, 64);
    const res = await deps.identity.provisionTenant({ name, kind: "customer", ownerEmail: e, residency: "eu" });
    if (res.status !== "ok") throw fail("sign-up-failed");
    const tenantId = String(res.value.tenantId);
    const rows = (await store.query("SELECT principal_id FROM identity.principals WHERE email = $1", [e])) as {
      principal_id: unknown;
    }[];
    const first = rows[0];
    if (first === undefined) throw fail("sign-up-failed");
    const user: UserDoc = {
      email: e,
      principalId: String(first.principal_id),
      tenantId,
      passwordHash: null,
      createdAt: nowIso(),
    };
    await docs.put("user", e, tenantId, user);
    return user;
  };

  const verifyCode = async (
    challengeId: string,
    code: string,
  ): Promise<{ sessionToken: string; deviceId: string; tenantId: string; needsPassword: boolean }> => {
    const doc =
      typeof challengeId === "string" ? await docs.get<ChallengeDoc>("challenge", challengeId) : null;
    if (doc === null || (doc.purpose !== "signin" && doc.purpose !== "signup")) throw fail("invalid-code");
    if (!(await checkCode(doc, code))) throw fail("invalid-code");
    await docs.remove("challenge", challengeId);
    let user = await userByEmail(doc.email);
    if (user === null) {
      if (doc.purpose !== "signup") throw fail("invalid-code");
      user = await provisionAccount(doc.email);
    }
    const session = await createSession(user, doc.deviceLabel);
    return { ...session, needsPassword: user.passwordHash === null };
  };

  const stepUp = async (sessionToken: string, proof: { password?: string; code?: string }): Promise<{ stepUpUntil: string }> => {
    const me = await needSession(sessionToken);
    const user = await userOfTenant(me.tenantId);
    let accepted = false;
    if (typeof proof.password === "string") {
      if (proof.password.length <= 200) {
        accepted = await verifyOrDummy(proof.password, user.passwordHash);
      }
    } else if (typeof proof.code === "string") {
      const candidates = (await docs.listByOwner<ChallengeDoc>("challenge", user.email)).filter(
        (c) => c.purpose === "signin" || c.purpose === "signup",
      );
      const latest = [...candidates].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0];
      if (latest !== undefined && (await checkCode(latest, proof.code))) {
        await docs.remove("challenge", latest.challengeId);
        accepted = true;
      }
    }
    if (!accepted) throw fail("bad-credentials");
    const until = addSeconds(deps.now(), 600);
    await docs.put("session", me.tokenHash, me.tenantId, { ...me, stepUpUntil: until });
    return { stepUpUntil: until };
  };

  const requireStepUp = async (sessionToken: string): Promise<void> => {
    const me = await needSession(sessionToken);
    if (me.stepUpUntil === null) throw fail("step-up-required");
  };

  // Implemented here because the password tests already observe session liveness;
  // WU-EXT-IDENTITY-05 exercises it fully.
  const resolveSession = async (
    sessionToken: string,
  ): Promise<{ tenantId: string; deviceId: string; stepUpUntil: string | null } | null> => {
    const s = await loadSession(sessionToken);
    if (s === null) return null;
    return { tenantId: s.doc.tenantId, deviceId: s.doc.deviceId, stepUpUntil: s.doc.stepUpUntil };
  };

  const changeEmail = async (
    sessionToken: string,
    newEmail: string,
  ): Promise<{ challengeOld: string; challengeNew: string }> => {
    await requireStepUp(sessionToken);
    const me = await needSession(sessionToken);
    const user = await userOfTenant(me.tenantId);
    const n = normalizeEmail(newEmail);
    if (n === null || n === user.email) throw fail("invalid-email");
    if (isDisposableDomain(emailDomain(n))) await guard("auth.signup.disposable", emailDomain(n));
    const taken = (await userByEmail(n)) !== null;
    for (const existing of await docs.listByOwner<ChallengeDoc>("challenge", user.email)) {
      if (existing.purpose === "email-old" || existing.purpose === "email-new") {
        await docs.remove("challenge", existing.challengeId);
      }
    }
    const old = await issueChallenge("email-old", user.email, "", {
      ownerEmail: user.email,
      newEmail: n,
      keepGroup: true,
    });
    const neu = await issueChallenge("email-new", n, "", {
      ownerEmail: user.email,
      newEmail: n,
      keepGroup: true,
      decoy: taken,
    });
    const a = await docs.get<ChallengeDoc>("challenge", old.challengeId);
    const b = await docs.get<ChallengeDoc>("challenge", neu.challengeId);
    if (a !== null && b !== null) {
      await docs.put("challenge", a.challengeId, user.email, { ...a, pairId: b.challengeId });
      await docs.put("challenge", b.challengeId, user.email, { ...b, pairId: a.challengeId });
    }
    return { challengeOld: old.challengeId, challengeNew: neu.challengeId };
  };

  const confirmEmailChange = async (
    challengeOld: string,
    codeOld: string,
    challengeNew: string,
    codeNew: string,
  ): Promise<void> => {
    const a = typeof challengeOld === "string" ? await docs.get<ChallengeDoc>("challenge", challengeOld) : null;
    const b = typeof challengeNew === "string" ? await docs.get<ChallengeDoc>("challenge", challengeNew) : null;
    if (a === null || b === null) throw fail("invalid-code");
    if (a.purpose !== "email-old" || b.purpose !== "email-new") throw fail("invalid-code");
    if (a.pairId !== b.challengeId || b.pairId !== a.challengeId) throw fail("invalid-code");
    const okA = await checkCode(a, codeOld, a.email);
    const okB = await checkCode(b, codeNew, a.email);
    if (!okA || !okB) throw fail("invalid-code");
    const user = await userByEmail(a.email);
    const n = a.newEmail;
    if (user === null || n === null || (await userByEmail(n)) !== null) throw fail("invalid-code");
    await docs.put("user", n, user.tenantId, { ...user, email: n });
    await docs.remove("user", a.email);
    await store.query("UPDATE identity.principals SET email = $2 WHERE principal_id = $1", [user.principalId, n]);
    await docs.remove("challenge", a.challengeId);
    await docs.remove("challenge", b.challengeId);
  };

  return {
    signUp,
    requestCode,
    verifyCode,
    setPassword,
    signInWithPassword,
    requestPasswordReset,
    resetPassword,
    resolveSession,
    listDevices,
    revokeDevice,
    reportDeviceSync,
    stepUp,
    requireStepUp,
    signOutEverywhere,
    changeEmail,
    confirmEmailChange,
  };
}
