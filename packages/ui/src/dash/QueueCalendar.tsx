// The schedule view of the dashboard kit: a week, month or agenda of queued
// items with pointer drag and a keyboard path as complete as the pointer one.
// Binds DB-CAL-05. Every visible word arrives through `labels`.
"use client";
import * as React from "react";
import { Icon } from "./Icon";
import { EmptyState } from "./Widget";
import { usePrefersReducedMotion } from "./motion";
import {
  buildCalendarModel, checkMove, dayKey, shiftLocal,
  type CalendarView, type MoveRefusal, type QueueItem, type QueueStatus,
} from "./queue-model";

export interface QueueCalendarLabels {
  views: Readonly<Record<CalendarView, string>>;
  previous: string;
  next: string;
  today: string;
  empty: string;
  pickUp: string;
  moved: string;
  refused: Readonly<Record<MoveRefusal, string>>;
  conflict: string;
  status: Readonly<Record<QueueStatus, string>>;
}

export interface QueueCalendarProps {
  items: readonly QueueItem[];
  view: CalendarView;
  anchor: string;
  now: string;
  timeZone: string;
  locale: string;
  weekStartsOn: 0 | 1;
  conflictWindowMinutes: number;
  labels: QueueCalendarLabels;
  onViewChange: (view: CalendarView) => void;
  onAnchorChange: (anchorIso: string) => void;
  onMove: (itemId: string, newStartsAt: string) => void;
  onOpen: (item: QueueItem) => void;
  onEmptyDay?: (dayKey: string) => void;
}

const STATUS_MARK: Readonly<Record<QueueStatus, { icon: string; tone: string; loud: boolean }>> = {
  queued: { icon: "clock", tone: "var(--k-accent)", loud: false },
  published: { icon: "circleCheck", tone: "var(--k-success)", loud: false },
  failed: { icon: "octagon", tone: "var(--k-danger)", loud: true },
  unconfirmed: { icon: "triangle", tone: "var(--k-warning)", loud: true },
  blocked: { icon: "lock", tone: "var(--k-warning)", loud: true },
};

const VIEW_ORDER: readonly CalendarView[] = ["week", "month", "agenda"];

function fill(template: string, vars: Readonly<Record<string, string>>): string {
  return template.split("{title}").join(vars.title ?? "").split("{when}").join(vars.when ?? "");
}

function dayDiffDays(fromDay: string, toDay: string): number {
  const [fy, fm, fd] = fromDay.split("-").map(Number);
  const [ty, tm, td] = toDay.split("-").map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
}

/** Anchor moved by whole local months, keeping the local time of day. */
function moveMonth(anchorIso: string, timeZone: string, delta: number): string {
  const [y, m, d] = dayKey(anchorIso, timeZone).split("-").map(Number);
  let ny = y;
  let nm = m + delta;
  while (nm < 1) { nm += 12; ny -= 1; }
  while (nm > 12) { nm -= 12; ny += 1; }
  const dim = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  const dd = Math.min(d, dim);
  return shiftLocal(anchorIso, timeZone, dayDiffDays(dayKey(anchorIso, timeZone), `${ny}-${String(nm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`), 0);
}

export function QueueCalendar(props: QueueCalendarProps): JSX.Element {
  const {
    items, view, anchor, now, timeZone, locale, weekStartsOn,
    conflictWindowMinutes, labels, onViewChange, onAnchorChange, onMove, onOpen, onEmptyDay,
  } = props;
  const reduced = usePrefersReducedMotion();
  const [picked, setPicked] = React.useState<{ id: string; target: string } | null>(null);
  const [dragId, setDragId] = React.useState<string | null>(null);
  const [dropDay, setDropDay] = React.useState<string | null>(null);
  const [announcement, setAnnouncement] = React.useState("");
  const [notice, setNotice] = React.useState<string | null>(null);
  const gridRef = React.useRef<HTMLDivElement | null>(null);

  let model: ReturnType<typeof buildCalendarModel> | null = null;
  try {
    model = buildCalendarModel({ view, anchor, timeZone, weekStartsOn, items, conflictWindowMinutes });
  } catch {
    model = null;
  }
  if (model === null) {
    return (
      <section className="dash-queue">
        <EmptyState art="empty-tray" text={labels.empty} />
        <div className="dash-queue-live" aria-live="polite" />
      </section>
    );
  }
  const calendar = model;
  const hasItems = calendar.days.some((cell) => cell.items.length > 0);

  const titleFmt = new Intl.DateTimeFormat(locale, { timeZone, month: "long", year: "numeric" });
  const weekdayFmt = new Intl.DateTimeFormat(locale, { timeZone, weekday: "short" });
  const dayNumFmt = new Intl.DateTimeFormat(locale, { timeZone, day: "numeric" });
  const timeFmt = new Intl.DateTimeFormat(locale, { timeZone, hour: "numeric", minute: "2-digit" });
  const longFmt = new Intl.DateTimeFormat(locale, { timeZone, weekday: "long", month: "long", day: "numeric" });

  const anchorDay = dayKey(anchor, timeZone);
  const titleInstant = view === "month"
    ? anchor
    : shiftLocal(anchor, timeZone, dayDiffDays(anchorDay, calendar.rangeStartDay), 0);

  function cellInstant(day: string): string {
    return shiftLocal(anchor, timeZone, dayDiffDays(anchorDay, day), 0);
  }

  function refuse(reason: MoveRefusal): void {
    const text = labels.refused[reason];
    setNotice(text);
    setAnnouncement(text);
  }

  function drop(item: QueueItem, targetIso: string): void {
    const checked = checkMove(item, targetIso, now);
    if (checked.ok) {
      setPicked(null);
      setDragId(null);
      setDropDay(null);
      setNotice(null);
      setAnnouncement(fill(labels.moved, { title: item.title, when: timeFmt.format(new Date(targetIso)) }));
      onMove(item.id, targetIso);
    } else {
      refuse(checked.reason);
    }
  }

  function dropOnDay(item: QueueItem, day: string): void {
    drop(item, shiftLocal(item.startsAt, timeZone, dayDiffDays(dayKey(item.startsAt, timeZone), day), 0));
  }

  function onChipKeyDown(event: React.KeyboardEvent, item: QueueItem): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const active = picked !== null && picked.id === item.id ? picked : null;
    if (active !== null) {
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        setPicked({ id: item.id, target: shiftLocal(active.target, timeZone, -1, 0) });
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        setPicked({ id: item.id, target: shiftLocal(active.target, timeZone, 1, 0) });
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        setPicked({ id: item.id, target: shiftLocal(active.target, timeZone, 0, -60) });
      } else if (event.key === "ArrowDown") {
        event.preventDefault();
        setPicked({ id: item.id, target: shiftLocal(active.target, timeZone, 0, 60) });
      } else if (event.key === "Enter") {
        event.preventDefault();
        drop(item, active.target);
      } else if (event.key === "Escape" || event.key === "Esc") {
        event.preventDefault();
        setPicked(null);
      }
      return;
    }
    if (item.status !== "queued") return;
    if (event.key === "m" || event.key === "M") {
      event.preventDefault();
      setPicked({ id: item.id, target: item.startsAt });
      setAnnouncement(fill(labels.pickUp, { title: item.title }));
    }
  }

  function onGridKeyDown(event: React.KeyboardEvent): void {
    if (picked !== null) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight" && event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    const target = event.target as HTMLElement;
    if (target.tagName !== "BUTTON") return;
    const root = gridRef.current;
    if (root === null) return;
    const buttons: HTMLElement[] = Array.from(root.querySelectorAll("button"));
    const index = buttons.indexOf(target);
    if (index < 0) return;
    event.preventDefault();
    const next = event.key === "ArrowLeft" || event.key === "ArrowUp" ? index - 1 : index + 1;
    buttons[(next + buttons.length) % buttons.length]?.focus();
  }

  function step(delta: number): void {
    setPicked(null);
    if (view === "month") onAnchorChange(moveMonth(anchor, timeZone, delta));
    else onAnchorChange(shiftLocal(anchor, timeZone, delta * 7, 0));
  }

  const pickedDay = picked === null ? null : dayKey(picked.target, timeZone);
  const hotDay = dropDay ?? pickedDay;

  function renderChip(item: QueueItem & { conflict: boolean }): JSX.Element {
    const movable = item.status === "queued";
    const mark = STATUS_MARK[item.status];
    const timeText = timeFmt.format(new Date(item.startsAt));
    const name = `${item.title}, ${timeText}, ${labels.status[item.status]}${item.conflict ? `, ${labels.conflict}` : ""}`;
    return (
      <button
        key={item.id}
        type="button"
        className="dash-queue-chip"
        aria-label={name}
        draggable={movable}
        data-picked={picked !== null && picked.id === item.id ? "" : undefined}
        onClick={() => {
          if (picked !== null && picked.id === item.id) return;
          onOpen(item);
        }}
        onKeyDown={(event) => onChipKeyDown(event, item)}
        onDragStart={(event) => {
          if (!movable) return;
          if (event.dataTransfer !== undefined) {
            event.dataTransfer.setData("text/plain", item.id);
            event.dataTransfer.effectAllowed = "move";
          }
          setPicked(null);
          setDragId(item.id);
        }}
        onDragEnd={() => {
          setDragId(null);
          setDropDay(null);
        }}
      >
        <span>{timeText}</span>
        <span>{item.title}</span>
        <span style={{ color: mark.tone }}>
          <Icon name={mark.icon} size={16} />
          <span className={mark.loud ? undefined : "dash-visually-hidden"}>{labels.status[item.status]}</span>
        </span>
      </button>
    );
  }

  function renderCell(day: string, inRange: boolean, chips: readonly (QueueItem & { conflict: boolean })[]): JSX.Element {
    const instant = new Date(cellInstant(day));
    const head = `${weekdayFmt.format(instant)} ${dayNumFmt.format(instant)}`;
    const shown = view === "month" && chips.length > 3 ? chips.slice(0, 3) : chips;
    const rest = chips.length - shown.length;
    const body = (
      <>
        <span>{head}</span>
        {shown.map(renderChip)}
        {rest > 0 ? (
          <button
            type="button"
            className="dash-queue-more"
            onClick={() => {
              onViewChange("agenda");
              onAnchorChange(chips[0].startsAt);
            }}
          >
            {`+${rest}`}
          </button>
        ) : null}
      </>
    );
    const interactive = onEmptyDay !== undefined && (view === "week" || view === "month") && chips.length === 0;
    if (interactive) {
      return (
        <button
          key={day}
          type="button"
          role="gridcell"
          className="dash-queue-cell"
          data-day={day}
          data-out={inRange ? undefined : ""}
          data-drop={hotDay === day ? "" : undefined}
          aria-label={longFmt.format(instant)}
          onClick={() => onEmptyDay?.(day)}
          onDragOver={(event) => {
            const found = items.find((entry) => entry.id === dragId);
            if (found === undefined || found.status !== "queued") return;
            event.preventDefault();
            if (event.dataTransfer !== undefined) event.dataTransfer.dropEffect = "move";
            if (dropDay !== day) setDropDay(day);
          }}
          onDrop={(event) => {
            event.preventDefault();
            const found = items.find((entry) => entry.id === dragId);
            setDragId(null);
            setDropDay(null);
            if (found !== undefined && found.status === "queued") dropOnDay(found, day);
          }}
        >
          {body}
        </button>
      );
    }
    return (
      <div
        key={day}
        role="gridcell"
        className="dash-queue-cell"
        data-day={day}
        data-out={inRange ? undefined : ""}
        data-drop={hotDay === day ? "" : undefined}
        aria-label={longFmt.format(instant)}
        onDragOver={(event) => {
          const found = items.find((entry) => entry.id === dragId);
          if (found === undefined || found.status !== "queued") return;
          event.preventDefault();
          if (event.dataTransfer !== undefined) event.dataTransfer.dropEffect = "move";
          if (dropDay !== day) setDropDay(day);
        }}
        onDrop={(event) => {
          event.preventDefault();
          const found = items.find((entry) => entry.id === dragId);
          setDragId(null);
          setDropDay(null);
          if (found !== undefined && found.status === "queued") dropOnDay(found, day);
        }}
      >
        {body}
      </div>
    );
  }

  const rows: readonly (typeof calendar.days)[] = view === "month"
    ? Array.from({ length: Math.ceil(calendar.days.length / 7) }, (_, i) => calendar.days.slice(i * 7, i * 7 + 7))
    : [calendar.days];

  return (
    <section className="dash-queue" data-reduced={reduced ? "" : undefined} data-view={view}>
      <div className="dash-queue-head">
        <button type="button" aria-label={labels.previous} onClick={() => step(-1)}>
          <Icon name="chevronLeft" size={20} />
        </button>
        <button type="button" aria-label={labels.next} onClick={() => step(1)}>
          <Icon name="chevronRight" size={20} />
        </button>
        <button type="button" onClick={() => onAnchorChange(now)}>{labels.today}</button>
        <p className="dash-widget-title">{titleFmt.format(new Date(titleInstant))}</p>
        <span className="dash-spacer" />
        {VIEW_ORDER.map((candidate) => (
          <button
            key={candidate}
            type="button"
            aria-pressed={view === candidate}
            onClick={() => onViewChange(candidate)}
          >
            {labels.views[candidate]}
          </button>
        ))}
      </div>
      {notice === null ? null : <p className="dash-status-time" data-queue-notice>{notice}</p>}
      {hasItems ? (
        <div ref={gridRef} role="grid" className="dash-queue-grid" data-view={view} onKeyDown={onGridKeyDown}>
          {rows.map((row, index) => (
            <div key={index} role="row" style={{ display: "contents" }}>
              {row.map((cell) => renderCell(cell.dayKey, cell.inRange, cell.items))}
            </div>
          ))}
        </div>
      ) : (
        <EmptyState art="empty-tray" text={labels.empty} />
      )}
      <div className="dash-queue-live" aria-live="polite">{announcement}</div>
    </section>
  );
}
