// The pure notification model of the dashboard kit: grouping, counts and
// day headings for NotificationCenter. Binds KB-NOT-01. No React, no
// browser: every function is a pure function of its input.
import { dayKey as localDay } from "./queue-model";

export type NoticeTone = 'neutral' | 'success' | 'warning' | 'danger';

export interface NoticeItem {
  id: string;
  title: string;
  detail: string | null;
  /** ISO-8601 UTC instant. */
  at: string;
  read: boolean;
  tone: NoticeTone;
  /** Both set or both null: the optional action link. */
  href: string | null;
  actionLabel: string | null;
}

export type NoticeFilter = 'all' | 'unread';

export interface NoticeGroup {
  /** Local day (YYYY-MM-DD) in the grouping zone. */
  dayKey: string;
  items: readonly NoticeItem[];
}

export function unreadCount(items: readonly NoticeItem[]): number {
  return items.filter((item) => !item.read).length;
}

/**
 * Groups by the local day of `at` in `timeZone` (dayKey from queue-model).
 * Days newest first; items inside a day newest first (ties by id ascending).
 * Filter 'unread' drops read items; groups left empty are dropped.
 * An unknown zone throws RangeError.
 */
export function groupNotices(
  items: readonly NoticeItem[],
  timeZone: string,
  filter: NoticeFilter,
): NoticeGroup[] {
  const sorted = [...items].sort((a, b) => {
    const at = Date.parse(a.at);
    const bt = Date.parse(b.at);
    if (at !== bt) return bt - at;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  const kept = filter === 'unread' ? sorted.filter((item) => !item.read) : sorted;
  const order: string[] = [];
  const byDay = new Map<string, NoticeItem[]>();
  for (const item of kept) {
    const day = localDay(item.at, timeZone);
    const list = byDay.get(day);
    if (list === undefined) {
      byDay.set(day, [item]);
      order.push(day);
    } else {
      list.push(item);
    }
  }
  return order.map((day) => ({ dayKey: day, items: byDay.get(day) ?? [] }));
}

/**
 * The `today` or `yesterday` word when dayKey equals the local day of `now`
 * or the day before; otherwise the full date of that day key in the zone.
 */
export function dayHeading(
  day: string,
  now: string,
  timeZone: string,
  locale: string,
  words: { today: string; yesterday: string },
): string {
  const todayKey = localDay(now, timeZone);
  const before = new Date(Date.parse(now) - 86_400_000).toISOString();
  const yesterdayKey = localDay(before, timeZone);
  if (day === todayKey) return words.today;
  if (day === yesterdayKey) return words.yesterday;
  return new Intl.DateTimeFormat(locale, { timeZone, dateStyle: 'full' }).format(
    new Date(day + 'T12:00:00Z'),
  );
}
