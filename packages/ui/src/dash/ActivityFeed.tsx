// The activity feed: what happened recently, on a hairline spine.
// Binds product-ui.spec.md section 12.2.
"use client";
import * as React from "react";
import type { FeedItem } from "./types";
import { Icon } from "./Icon";
import { relativeTime } from "./format";

export interface ActivityFeedProps {
  items: FeedItem[];
  now?: Date;
  max?: number;
  onOpen?: (item: FeedItem) => void;
}

export function ActivityFeed(props: ActivityFeedProps): JSX.Element {
  const { items, now, max = 8, onOpen } = props;
  const shown = items.slice(0, max);
  const previous = React.useRef<Set<string> | null>(null);
  const fresh = new Set<string>();
  if (previous.current !== null) {
    for (const item of shown) {
      if (!previous.current.has(item.id)) fresh.add(item.id);
    }
  }
  React.useEffect(() => {
    previous.current = new Set(items.map((item) => item.id));
  });

  return (
    <ul className="dash-feed">
      {shown.map((item) => {
        const title = item.href !== undefined
          ? <a className="dash-feed-title" href={item.href}>{item.title}</a>
          : onOpen !== undefined
            ? <button type="button" className="dash-feed-title" onClick={() => onOpen(item)}>{item.title}</button>
            : <span className="dash-feed-title">{item.title}</span>;
        return (
          <li key={item.id} className="dash-feed-row" data-new={fresh.has(item.id) ? "" : undefined}>
            <span className="dash-bubble">
              <Icon name={item.kind} size={16} />
            </span>
            <span className="dash-feed-main">
              {title}
              {item.detail === undefined ? null : <span className="dash-feed-detail">{item.detail}</span>}
            </span>
            <time className="dash-feed-time" dateTime={item.at}>{relativeTime(item.at, now)}</time>
          </li>
        );
      })}
    </ul>
  );
}
