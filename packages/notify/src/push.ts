import type { PlatformStore } from "@fp/data";
import { EXT_SQL } from "./ext-sql.js";

export interface PushSubscriptionRecord { id: string; tenantId: string; deviceId: string; endpoint: string; p256dhB64: string; authB64: string; createdAt: string }

export interface WebPushProvider { send(sub: PushSubscriptionRecord, payload: { title: string; body: string; url: string; tag: string }): Promise<{ status: "sent" | "gone" | "failed" }> }

export const MAX_PUSH_SUBSCRIPTIONS_PER_TENANT = 20;
export const PRIVATE_REMINDER_TITLE = "Task reminder";

const KEY_RE = /^[A-Za-z0-9_-]{8,256}$/;

function toIso(v: unknown): string {
  return v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString();
}

export function maskTitleIfPrivate(title: string, isPrivate: boolean): string {
  return isPrivate ? "Task reminder" : title;
}

function storeFailed(code: string): Error {
  return new Error("push.store_failed: " + code);
}

export function createPushRegistry(deps: {
  store: PlatformStore;
  provider: WebPushProvider;
  now: () => Date;
  newId: () => string;
}): {
  register(rec: Omit<PushSubscriptionRecord, "id" | "createdAt">): Promise<PushSubscriptionRecord>;
  removeForDevice(tenantId: string, deviceId: string): Promise<void>;
  listForTenant(tenantId: string): Promise<PushSubscriptionRecord[]>;
  sendToTenant(
    tenantId: string,
    payload: { title: string; body: string; url: string; tag: string },
  ): Promise<{ sent: number; removed: number; failed: number }>;
} {
  const register = async (
    rec: Omit<PushSubscriptionRecord, "id" | "createdAt">,
  ): Promise<PushSubscriptionRecord> => {
    if (typeof rec.tenantId !== "string" || rec.tenantId.length < 1 || rec.tenantId.length > 128) {
      throw new RangeError("push.invalid_subscription: tenantId");
    }
    if (typeof rec.deviceId !== "string" || rec.deviceId.length < 1 || rec.deviceId.length > 128) {
      throw new RangeError("push.invalid_subscription: deviceId");
    }
    if (
      typeof rec.endpoint !== "string" ||
      rec.endpoint.length < 10 ||
      rec.endpoint.length > 2048 ||
      !rec.endpoint.startsWith("https://")
    ) {
      throw new RangeError("push.invalid_subscription: endpoint");
    }
    if (typeof rec.p256dhB64 !== "string" || !KEY_RE.test(rec.p256dhB64)) {
      throw new RangeError("push.invalid_subscription: p256dhB64");
    }
    if (typeof rec.authB64 !== "string" || !KEY_RE.test(rec.authB64)) {
      throw new RangeError("push.invalid_subscription: authB64");
    }
    const record: PushSubscriptionRecord = {
      id: deps.newId(),
      tenantId: rec.tenantId,
      deviceId: rec.deviceId,
      endpoint: rec.endpoint,
      p256dhB64: rec.p256dhB64,
      authB64: rec.authB64,
      createdAt: deps.now().toISOString(),
    };
    const result = await deps.store.tx(async (t) => {
      const del = await t.query(EXT_SQL.pushDeleteForDevice, [record.tenantId, record.deviceId]);
      if (del.status === "error") return del;
      const counted = await t.query<{ n: string }>(EXT_SQL.pushCountForTenant, [record.tenantId]);
      if (counted.status === "error") return counted;
      const n = Number(counted.status === "ok" ? counted.value[0]?.n : "0");
      if (n >= 20) {
        // Same value as err(makeError({ ... })) spells in §5.2; written
        // literally so this file imports no value beyond ./ext-sql.js (WU-09).
        return {
          status: "error",
          error: {
            class: "validation",
            code: "push.too_many_subscriptions",
            userMessage: "Too many browsers are subscribed.",
            operatorDetail: "limit 20",
            retryable: false,
          },
        };
      }
      const inserted = await t.query(EXT_SQL.pushInsert, [
        record.id,
        record.tenantId,
        record.deviceId,
        record.endpoint,
        record.p256dhB64,
        record.authB64,
        record.createdAt,
      ]);
      if (inserted.status === "error") return inserted;
      return { status: "ok", value: undefined };
    });
    if (result.status === "error") {
      if (result.error.code === "push.too_many_subscriptions") {
        throw new RangeError("push.too_many_subscriptions");
      }
      throw storeFailed(result.error.code);
    }
    return record;
  };

  const removeForDevice = async (tenantId: string, deviceId: string): Promise<void> => {
    const res = await deps.store.query(EXT_SQL.pushDeleteForDevice, [tenantId, deviceId]);
    if (res.status === "error") throw storeFailed(res.error.code);
  };

  const listForTenant = async (tenantId: string): Promise<PushSubscriptionRecord[]> => {
    const res = await deps.store.query<Record<string, unknown>>(EXT_SQL.pushListForTenant, [tenantId]);
    if (res.status === "error") throw storeFailed(res.error.code);
    const rows = res.status === "ok" ? res.value : [];
    return rows.map((row) => ({
      id: String(row["subscription_id"]),
      tenantId: String(row["tenant_id"]),
      deviceId: String(row["device_id"]),
      endpoint: String(row["endpoint"]),
      p256dhB64: String(row["p256dh_b64"]),
      authB64: String(row["auth_b64"]),
      createdAt: toIso(row["created_at"]),
    }));
  };

  const sendToTenant = async (
    tenantId: string,
    payload: { title: string; body: string; url: string; tag: string },
  ): Promise<{ sent: number; removed: number; failed: number }> => {
    const clean = {
      title: payload.title.slice(0, 120),
      body: payload.body.slice(0, 240),
      url: payload.url.startsWith("/") || payload.url.startsWith("https://") ? payload.url : "/",
      tag: payload.tag.slice(0, 64),
    };
    const subs = await listForTenant(tenantId);
    let sent = 0;
    let removed = 0;
    let failed = 0;
    for (const sub of subs) {
      let status: "sent" | "gone" | "failed";
      try {
        status = (await deps.provider.send(sub, clean)).status;
      } catch {
        status = "failed";
      }
      if (status === "sent") {
        sent += 1;
      } else if (status === "gone") {
        await deps.store.query(EXT_SQL.pushDeleteById, [tenantId, sub.id]);
        removed += 1;
      } else {
        failed += 1;
      }
    }
    return { sent, removed, failed };
  };

  return { register, removeForDevice, listForTenant, sendToTenant };
}
