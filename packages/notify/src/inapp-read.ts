import type { PlatformStore } from "@fp/data";
import { EXT_SQL } from "./ext-sql.js";

export interface InAppNotice {
  id: string;
  tenantId: string;
  category: string;
  title: string;
  body: string;
  linkUrl: string | null;
  createdAt: string;
  readAt: string | null;
}

export const NOTICE_CATEGORIES: readonly ["task_reminder", "conflict_digest", "quota", "billing", "security"] = [
  "task_reminder",
  "conflict_digest",
  "quota",
  "billing",
  "security",
];
export const NOTICE_RETENTION_DAYS = 30;
export const NOTICE_MAX_ITEMS = 100;
export const DAY_MS = 86400000;

function toIso(v: unknown): string {
  return v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString();
}

function cutoffIso(): string {
  return new Date(Date.now() - NOTICE_RETENTION_DAYS * DAY_MS).toISOString();
}

function storeFailed(code: string): Error {
  return new Error("notify.inapp_store_failed: " + code);
}

export function isMandatoryNoticeCategory(category: string): boolean {
  return category === "billing" || category === "security";
}

export async function addInAppNotice(
  store: PlatformStore,
  notice: {
    id: string;
    tenantId: string;
    category: string;
    title: string;
    body: string;
    linkUrl: string | null;
    createdAt: Date;
  },
): Promise<InAppNotice> {
  if (!(NOTICE_CATEGORIES as readonly string[]).includes(notice.category)) {
    throw new RangeError("notify.invalid_category");
  }
  if (typeof notice.title !== "string" || notice.title.length < 1 || notice.title.length > 120) {
    throw new RangeError("notify.invalid_notice: title");
  }
  if (typeof notice.body !== "string" || notice.body.length > 500) {
    throw new RangeError("notify.invalid_notice: body");
  }
  if (
    notice.linkUrl !== null &&
    (typeof notice.linkUrl !== "string" ||
      (!notice.linkUrl.startsWith("/") && !notice.linkUrl.startsWith("https://")))
  ) {
    throw new RangeError("notify.invalid_notice: linkUrl");
  }
  if (typeof notice.tenantId !== "string" || notice.tenantId.length < 1 || notice.tenantId.length > 128) {
    throw new RangeError("notify.invalid_notice: tenantId");
  }
  if (typeof notice.id !== "string" || notice.id.length < 1 || notice.id.length > 128) {
    throw new RangeError("notify.invalid_notice: id");
  }
  const createdAt = notice.createdAt.toISOString();
  const inserted = await store.query(EXT_SQL.noticeInsert, [
    notice.id,
    notice.tenantId,
    notice.category,
    notice.title,
    notice.body,
    notice.linkUrl,
    createdAt,
  ]);
  if (inserted.status === "error") throw storeFailed(inserted.error.code);
  const trimmed = await store.query(EXT_SQL.noticeTrim, [notice.tenantId]);
  if (trimmed.status === "error") throw storeFailed(trimmed.error.code);
  return {
    id: notice.id,
    tenantId: notice.tenantId,
    category: notice.category,
    title: notice.title,
    body: notice.body,
    linkUrl: notice.linkUrl,
    createdAt,
    readAt: null,
  };
}

export async function listInAppNotices(
  store: PlatformStore,
  tenantId: string,
  limit: number,
): Promise<InAppNotice[]> {
  const n = Number.isFinite(limit) ? Math.min(100, Math.max(1, Math.trunc(limit))) : 100;
  const res = await store.query<Record<string, unknown>>(EXT_SQL.noticeList, [tenantId, cutoffIso(), n]);
  if (res.status === "error") throw storeFailed(res.error.code);
  const rows = res.status === "ok" ? res.value : [];
  return rows.map((row) => ({
    id: String(row["notice_id"]),
    tenantId: String(row["tenant_id"]),
    category: String(row["category"]),
    title: String(row["title"]),
    body: String(row["body"]),
    linkUrl: (row["link_url"] as string | null) ?? null,
    createdAt: toIso(row["created_at"]),
    readAt: row["read_at"] === null || row["read_at"] === undefined ? null : toIso(row["read_at"]),
  }));
}

export async function countUnreadNotices(store: PlatformStore, tenantId: string): Promise<number> {
  const res = await store.query<{ n: string }>(EXT_SQL.noticeCountUnread, [tenantId, cutoffIso()]);
  if (res.status === "error") throw storeFailed(res.error.code);
  const rows = res.status === "ok" ? res.value : [];
  return Number(rows[0]?.n ?? "0");
}

export async function purgeExpiredNotices(store: PlatformStore, at: Date): Promise<number> {
  const res = await store.query<Record<string, unknown>>(
    EXT_SQL.noticePurge,
    [new Date(at.getTime() - NOTICE_RETENTION_DAYS * DAY_MS).toISOString()],
  );
  if (res.status === "error") throw storeFailed(res.error.code);
  return res.status === "ok" ? res.value.length : 0;
}

export async function markNoticeRead(
  store: PlatformStore,
  tenantId: string,
  noticeId: string,
  at: Date,
): Promise<void> {
  const res = await store.query(EXT_SQL.noticeMarkRead, [tenantId, noticeId, at.toISOString()]);
  if (res.status === "error") throw storeFailed(res.error.code);
}
