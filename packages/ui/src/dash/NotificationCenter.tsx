// The notification center of the dashboard kit: a grouped, filterable list
// of notices with mark-read controls, plus the entry bell with its unread
// count. Binds KB-NOT-02 to KB-NOT-04. Every visible word arrives through
// `labels`; the kit adds none.
"use client";
import * as React from "react";
import { Icon } from "./Icon";
import { EmptyState } from "./Widget";
import { relativeTime } from "./format";
import {
  dayHeading, groupNotices, unreadCount,
  type NoticeFilter, type NoticeItem, type NoticeTone,
} from "./notification-model";

export interface NotificationCenterLabels {
  title: string;
  empty: string;
  emptyUnread: string;
  filterAll: string;
  filterUnread: string;
  markAllRead: string;
  markRead: string;
  /** Contains {n}: the unread sentence. */
  unreadCount: string;
  today: string;
  yesterday: string;
  /** Contains {n}: shown when items were cut by maxItems. */
  moreHidden: string;
  /** The visible word for each tone. */
  tones: Readonly<Record<NoticeTone, string>>;
}

export interface NotificationCenterProps {
  items: readonly NoticeItem[];
  now: string;
  timeZone: string;
  locale: string;
  labels: NotificationCenterLabels;
  filter: NoticeFilter;
  onFilterChange: (filter: NoticeFilter) => void;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onOpen?: (item: NoticeItem) => void;
  /** Rows kept at most, in order. Defaults to 50. */
  maxItems?: number;
}

export interface NotificationBellProps {
  count: number;
  open: boolean;
  onToggle: () => void;
  /** Accessible name, contains {n}. */
  label: string;
}

const FILTERS: readonly NoticeFilter[] = ["all", "unread"];

function fillCount(template: string, n: number): string {
  return template.split("{n}").join(String(n));
}

export function NotificationBell(props: NotificationBellProps): JSX.Element {
  const { count, open, onToggle, label } = props;
  return (
    <button
      type="button"
      className="dash-bell"
      aria-expanded={open}
      aria-label={label.split("{n}").join(String(count))}
      onClick={onToggle}
    >
      <Icon name="inbox" size={20} />
      {count > 0 ? (
        <span className="dash-bell-count" aria-hidden="true">
          {count > 99 ? "99+" : String(count)}
        </span>
      ) : null}
    </button>
  );
}

export function NotificationCenter(props: NotificationCenterProps): JSX.Element {
  const {
    items, now, timeZone, locale, labels, filter,
    onFilterChange, onMarkRead, onMarkAllRead, onOpen, maxItems = 50,
  } = props;
  const groups = groupNotices(items, timeZone, filter);
  const unread = unreadCount(items);
  const words = { today: labels.today, yesterday: labels.yesterday };

  let remaining = maxItems;
  const visible: { dayKey: string; items: NoticeItem[] }[] = [];
  for (const group of groups) {
    if (remaining <= 0) break;
    const slice = group.items.slice(0, remaining);
    remaining -= slice.length;
    if (slice.length > 0) visible.push({ dayKey: group.dayKey, items: slice });
  }
  const total = groups.reduce((sum, group) => sum + group.items.length, 0);
  const shown = maxItems - remaining;
  const hidden = total - shown;
  const at = new Date(now);

  return (
    <section className="dash-notices" aria-label={labels.title}>
      <div className="dash-notices-head">
        <h2 className="dash-notices-title">{labels.title}</h2>
        <p className="dash-notices-count">{fillCount(labels.unreadCount, unread)}</p>
        {unread > 0 ? (
          <button type="button" className="dash-notices-mark" onClick={onMarkAllRead}>
            {labels.markAllRead}
          </button>
        ) : null}
      </div>
      <div className="dash-notices-filter" role="group">
        {FILTERS.map((candidate) => (
          <button
            key={candidate}
            type="button"
            aria-pressed={filter === candidate}
            onClick={() => onFilterChange(candidate)}
          >
            {candidate === "all" ? labels.filterAll : labels.filterUnread}
          </button>
        ))}
      </div>
      {groups.length === 0 ? (
        <EmptyState art="empty-tray" text={filter === "unread" ? labels.emptyUnread : labels.empty} />
      ) : (
        visible.map((group) => (
          <div key={group.dayKey} className="dash-notices-day-group">
            <h3 className="dash-notices-day">
              {dayHeading(group.dayKey, now, timeZone, locale, words)}
            </h3>
            <ul className="dash-notices-list">
              {group.items.map((item) => (
                <li
                  key={item.id}
                  className="dash-notice"
                  data-read={item.read ? "true" : "false"}
                  data-tone={item.tone}
                >
                  <span className="dash-notice-tone">{labels.tones[item.tone]}</span>
                  <span className="dash-notice-main">
                    {onOpen !== undefined && item.href === null ? (
                      <button
                        type="button"
                        className="dash-notice-title"
                        onClick={() => onOpen(item)}
                      >
                        {item.title}
                      </button>
                    ) : (
                      <span className="dash-notice-title">{item.title}</span>
                    )}
                    {item.detail === null ? null : (
                      <span className="dash-notice-detail">{item.detail}</span>
                    )}
                    <time dateTime={item.at}>{relativeTime(item.at, at)}</time>
                    {item.href === null || item.actionLabel === null ? null : (
                      <a className="dash-notice-link" href={item.href}>{item.actionLabel}</a>
                    )}
                  </span>
                  {item.read ? null : (
                    <button
                      type="button"
                      className="dash-notice-mark"
                      onClick={() => onMarkRead(item.id)}
                    >
                      {labels.markRead}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
      {hidden > 0 ? (
        <p className="dash-notices-more">{fillCount(labels.moreHidden, hidden)}</p>
      ) : null}
    </section>
  );
}
