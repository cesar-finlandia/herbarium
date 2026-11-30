import type { PlatformStore } from "@fp/data";
import { ANDROID_SQL } from "./android-sql.js";

// The second kind of push subscription: an Android device (an FCM registration token) beside the browser's Web Push subscription of push.ts.
// The rules are the same as the web kind: one row per tenant and device, at most 20 per tenant, a payload cleaned before it leaves, a token the push service calls gone is removed.

export interface AndroidPushRecord { id: string; tenantId: string; deviceId: string; token: string; createdAt: string }

/** What the app receives: the data keys of an FCM data message. `route` is the path the tap opens (the web path of push.ts's `url`). */
export interface AndroidPushPayload { title: string; body: string; route: string; tag: string }

export interface FcmProvider { send(rec: AndroidPushRecord, payload: AndroidPushPayload): Promise<{ status: "sent" | "gone" | "failed" }> }

export const MAX_ANDROID_PUSH_TOKENS_PER_TENANT = 20;

const TOKEN_RE = /^[A-Za-z0-9_:.-]{20,4096}$/;

function toIso(v: unknown): string {
  return v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString();
}

function storeFailed(code: string): Error {
  return new Error("push.store_failed: " + code);
}

export function createAndroidPushRegistry(deps: {
  store: PlatformStore;
  provider: FcmProvider;
  now: () => Date;
  newId: () => string;
}): {
  register(rec: Omit<AndroidPushRecord, "id" | "createdAt">): Promise<AndroidPushRecord>;
  removeForDevice(tenantId: string, deviceId: string): Promise<void>;
  listForTenant(tenantId: string): Promise<AndroidPushRecord[]>;
  sendToTenant(tenantId: string, payload: AndroidPushPayload): Promise<{ sent: number; removed: number; failed: number }>;
} {
  const register = async (rec: Omit<AndroidPushRecord, "id" | "createdAt">): Promise<AndroidPushRecord> => {
    if (typeof rec.tenantId !== "string" || rec.tenantId.length < 1 || rec.tenantId.length > 128) {
      throw new RangeError("push.invalid_token: tenantId");
    }
    if (typeof rec.deviceId !== "string" || rec.deviceId.length < 1 || rec.deviceId.length > 128) {
      throw new RangeError("push.invalid_token: deviceId");
    }
    if (typeof rec.token !== "string" || !TOKEN_RE.test(rec.token)) {
      throw new RangeError("push.invalid_token: token");
    }
    const record: AndroidPushRecord = {
      id: deps.newId(),
      tenantId: rec.tenantId,
      deviceId: rec.deviceId,
      token: rec.token,
      createdAt: deps.now().toISOString(),
    };
    const result = await deps.store.tx(async (t) => {
      const del = await t.query(ANDROID_SQL.tokenDeleteForDevice, [record.tenantId, record.deviceId]);
      if (del.status === "error") return del;
      const counted = await t.query<{ n: string }>(ANDROID_SQL.tokenCountForTenant, [record.tenantId]);
      if (counted.status === "error") return counted;
      const n = Number(counted.status === "ok" ? counted.value[0]?.n : "0");
      if (n >= MAX_ANDROID_PUSH_TOKENS_PER_TENANT) {
        return {
          status: "error",
          error: {
            class: "validation",
            code: "push.too_many_tokens",
            userMessage: "Too many phones are registered.",
            operatorDetail: "limit 20",
            retryable: false,
          },
        };
      }
      const inserted = await t.query(ANDROID_SQL.tokenInsert, [record.id, record.tenantId, record.deviceId, record.token, record.createdAt]);
      if (inserted.status === "error") return inserted;
      return { status: "ok", value: undefined };
    });
    if (result.status === "error") {
      if (result.error.code === "push.too_many_tokens") throw new RangeError("push.too_many_tokens");
      throw storeFailed(result.error.code);
    }
    return record;
  };

  const removeForDevice = async (tenantId: string, deviceId: string): Promise<void> => {
    const res = await deps.store.query(ANDROID_SQL.tokenDeleteForDevice, [tenantId, deviceId]);
    if (res.status === "error") throw storeFailed(res.error.code);
  };

  const listForTenant = async (tenantId: string): Promise<AndroidPushRecord[]> => {
    const res = await deps.store.query<Record<string, unknown>>(ANDROID_SQL.tokenListForTenant, [tenantId]);
    if (res.status === "error") throw storeFailed(res.error.code);
    const rows = res.status === "ok" ? res.value : [];
    return rows.map((row) => ({
      id: String(row["token_id"]),
      tenantId: String(row["tenant_id"]),
      deviceId: String(row["device_id"]),
      token: String(row["token"]),
      createdAt: toIso(row["created_at"]),
    }));
  };

  const sendToTenant = async (tenantId: string, payload: AndroidPushPayload): Promise<{ sent: number; removed: number; failed: number }> => {
    const clean: AndroidPushPayload = {
      title: payload.title.slice(0, 120),
      body: payload.body.slice(0, 240),
      route: payload.route.startsWith("/") ? payload.route : "/",
      tag: payload.tag.slice(0, 64),
    };
    const records = await listForTenant(tenantId);
    let sent = 0;
    let removed = 0;
    let failed = 0;
    for (const rec of records) {
      let status: "sent" | "gone" | "failed";
      try {
        status = (await deps.provider.send(rec, clean)).status;
      } catch {
        status = "failed";
      }
      if (status === "sent") {
        sent += 1;
      } else if (status === "gone") {
        await deps.store.query(ANDROID_SQL.tokenDeleteById, [tenantId, rec.id]);
        removed += 1;
      } else {
        failed += 1;
      }
    }
    return { sent, removed, failed };
  };

  return { register, removeForDevice, listForTenant, sendToTenant };
}

/**
 * The FCM HTTP v1 adapter: sends a data message to one token. The access token (an OAuth token of the owner's Firebase service account, which lives outside the repository)
 * is given by `getAccessToken`; `fetchFn` is the global fetch unless a test gives another. A token that FCM says is unregistered or invalid is `gone`.
 */
export function createFcmProvider(cfg: {
  projectId: string;
  getAccessToken: () => Promise<string>;
  fetchFn?: (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ status: number; json(): Promise<unknown> }>;
}): FcmProvider {
  const doFetch = cfg.fetchFn ?? ((url, init) => fetch(url, init));
  return {
    async send(rec, payload) {
      const body = JSON.stringify({
        message: {
          token: rec.token,
          data: { title: payload.title, body: payload.body, route: payload.route, tag: payload.tag },
          android: { priority: "high", collapse_key: payload.tag },
        },
      });
      const res = await doFetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/messages:send`, {
        method: "POST",
        headers: { authorization: `Bearer ${await cfg.getAccessToken()}`, "content-type": "application/json" },
        body,
      });
      if (res.status >= 200 && res.status < 300) return { status: "sent" };
      const detail = JSON.stringify(await res.json().catch(() => ({})));
      if (res.status === 404 || (res.status === 400 && detail.includes("INVALID_ARGUMENT")) || detail.includes("UNREGISTERED")) return { status: "gone" };
      return { status: "failed" };
    },
  };
}
