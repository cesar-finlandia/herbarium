// The pure schedule model of the dashboard kit: calendar grids, move rules,
// free-slot search and wall-clock shifts. Binds DB-CAL-01 to DB-CAL-04.
// No React, no browser: every function is a pure function of its input.

export type QueueStatus = 'queued' | 'published' | 'failed' | 'unconfirmed' | 'blocked';

export interface QueueItem {
  id: string;
  startsAt: string;
  title: string;
  status: QueueStatus;
  lane: string;
  laneLabel: string;
}

export type CalendarView = 'week' | 'month' | 'agenda';

export interface CalendarCell {
  dayKey: string;
  inRange: boolean;
  items: readonly (QueueItem & { conflict: boolean })[];
}

export interface CalendarModel {
  view: CalendarView;
  timeZone: string;
  rangeStartDay: string;
  rangeEndDay: string;
  days: readonly CalendarCell[];
}

export type MoveRefusal = 'not_movable' | 'in_the_past' | 'same_time';

/** Local calendar day (YYYY-MM-DD) of an instant in a zone. */
export function dayKey(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date(iso));
}

interface LocalParts {
  y: number;
  m: number;
  d: number;
  h: number;
  min: number;
  s: number;
}

function numberPart(parts: Intl.DateTimeFormatPart[], type: string): number {
  const found = parts.find((p) => p.type === type);
  return found === undefined ? 0 : Number(found.value);
}

/** Local wall-clock fields of an instant in a zone. Throws RangeError for an unknown zone. */
function localParts(iso: string, timeZone: string): LocalParts {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23',
    year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(new Date(iso));
  return {
    y: numberPart(parts, 'year'),
    m: numberPart(parts, 'month'),
    d: numberPart(parts, 'day'),
    h: numberPart(parts, 'hour'),
    min: numberPart(parts, 'minute'),
    s: numberPart(parts, 'second'),
  };
}

/** Zone offset in milliseconds at an instant: local-as-UTC minus UTC. */
function zoneOffsetMs(timeZone: string, utcMs: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23',
    year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(new Date(utcMs));
  const asUTC = Date.UTC(
    numberPart(parts, 'year'), numberPart(parts, 'month') - 1, numberPart(parts, 'day'),
    numberPart(parts, 'hour'), numberPart(parts, 'minute'), numberPart(parts, 'second'),
  );
  return asUTC - utcMs;
}

/** A local wall time back to an instant. A wall time that does not exist
 *  (spring-forward gap) resolves to the instant after the gap. */
function wallToInstantMs(
  y: number, m: number, d: number, h: number, min: number, s: number, ms: number,
  timeZone: string,
): number {
  const wall = Date.UTC(y, m - 1, d, h, min, s, ms);
  const first = zoneOffsetMs(timeZone, wall);
  const second = zoneOffsetMs(timeZone, wall - first);
  return wall - second;
}

/** Moves the local time of an instant by a number of days and minutes, keeping
 *  the zone's wall-clock meaning. */
export function shiftLocal(iso: string, timeZone: string, days: number, minutes: number): string {
  const p = localParts(iso, timeZone);
  const kept = new Date(iso);
  const totalMin = p.h * 60 + p.min + minutes;
  const carry = Math.floor(totalMin / 1440);
  const rest = totalMin - carry * 1440;
  const dayMs = Date.UTC(p.y, p.m - 1, p.d) + (days + carry) * 86_400_000;
  const day = new Date(dayMs);
  const instant = wallToInstantMs(
    day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(),
    Math.floor(rest / 60), rest % 60,
    kept.getUTCSeconds(), kept.getUTCMilliseconds(),
    timeZone,
  );
  return new Date(instant).toISOString();
}

function parseDayKey(day: string): { y: number; m: number; d: number } {
  const [y, m, d] = day.split('-').map(Number);
  return { y, m, d };
}

function dayKeyFromMs(ms: number): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Weekday (0 Sunday to 6 Saturday) of a YYYY-MM-DD calendar day. */
function weekdayOf(day: string): number {
  const { y, m, d } = parseDayKey(day);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function withinWindow(aMs: number, bMs: number, windowMinutes: number): boolean {
  return Math.abs(aMs - bMs) <= windowMinutes * 60_000;
}

function markConflicts(items: readonly QueueItem[], windowMinutes: number): (QueueItem & { conflict: boolean })[] {
  const times = items.map((item) => Date.parse(item.startsAt));
  const sorted = items
    .map((item, index) => ({ item, at: times[index] }))
    .sort((a, b) => (a.at === b.at ? (a.item.id < b.item.id ? -1 : a.item.id > b.item.id ? 1 : 0) : a.at - b.at));
  return sorted.map(({ item, at }) => ({
    ...item,
    conflict: sorted.some((other) =>
      other.item.id !== item.id
      && other.item.lane === item.lane
      && withinWindow(at, other.at, windowMinutes)),
  }));
}

/** weekStartsOn: 0 Sunday, 1 Monday. anchor is an ISO instant; its local day selects the week or month. */
export function buildCalendarModel(input: {
  view: CalendarView;
  anchor: string;
  timeZone: string;
  weekStartsOn: 0 | 1;
  items: readonly QueueItem[];
  conflictWindowMinutes: number;
}): CalendarModel {
  const { view, anchor, timeZone, weekStartsOn, items, conflictWindowMinutes } = input;
  const anchorDay = dayKey(anchor, timeZone);
  const { y: ay, m: am } = parseDayKey(anchorDay);

  let cells: CalendarCell[];
  if (view === 'agenda') {
    const seen = new Map<string, QueueItem[]>();
    for (const item of items) {
      const day = dayKey(item.startsAt, timeZone);
      if (day < anchorDay) continue;
      const list = seen.get(day);
      if (list === undefined) seen.set(day, [item]);
      else list.push(item);
    }
    const days = [...seen.keys()].sort().slice(0, 60);
    cells = days.map((day) => ({
      dayKey: day,
      inRange: true,
      items: markConflicts(seen.get(day) ?? [], conflictWindowMinutes),
    }));
    if (cells.length === 0) {
      return { view, timeZone, rangeStartDay: anchorDay, rangeEndDay: anchorDay, days: [] };
    }
    return {
      view, timeZone,
      rangeStartDay: cells[0].dayKey,
      rangeEndDay: cells[cells.length - 1].dayKey,
      days: cells,
    };
  }

  let startMs: number;
  let count: number;
  if (view === 'week') {
    const { y, m, d } = parseDayKey(anchorDay);
    const anchorMs = Date.UTC(y, m - 1, d);
    const back = (weekdayOf(anchorDay) - weekStartsOn + 7) % 7;
    startMs = anchorMs - back * 86_400_000;
    count = 7;
  } else {
    const firstMs = Date.UTC(ay, am - 1, 1);
    const back = (new Date(firstMs).getUTCDay() - weekStartsOn + 7) % 7;
    startMs = firstMs - back * 86_400_000;
    const lastMs = Date.UTC(ay, am, 0);
    const lastOffset = Math.round((lastMs - startMs) / 86_400_000);
    count = lastOffset > 34 ? 42 : 35;
  }

  const byDay = new Map<string, QueueItem[]>();
  for (const item of items) {
    const day = dayKey(item.startsAt, timeZone);
    const list = byDay.get(day);
    if (list === undefined) byDay.set(day, [item]);
    else list.push(item);
  }
  cells = [];
  for (let i = 0; i < count; i += 1) {
    const day = dayKeyFromMs(startMs + i * 86_400_000);
    const { m: dm } = parseDayKey(day);
    cells.push({
      dayKey: day,
      inRange: view === 'week' ? true : dm === am,
      items: markConflicts(byDay.get(day) ?? [], conflictWindowMinutes),
    });
  }
  return {
    view, timeZone,
    rangeStartDay: cells[0].dayKey,
    rangeEndDay: cells[cells.length - 1].dayKey,
    days: cells,
  };
}

/** targetIso is the new start. now is the current instant. */
export function checkMove(
  item: QueueItem,
  targetIso: string,
  now: string,
): { ok: true } | { ok: false; reason: MoveRefusal } {
  if (item.status !== 'queued') return { ok: false, reason: 'not_movable' };
  if (Date.parse(targetIso) <= Date.parse(now)) return { ok: false, reason: 'in_the_past' };
  if (Date.parse(targetIso) === Date.parse(item.startsAt)) return { ok: false, reason: 'same_time' };
  return { ok: true };
}

/** Returns the earliest instant strictly after `from` whose local time is in
 *  timesOfDay and for which no item with the same lane starts within
 *  conflictWindowMinutes. null when none. */
export function nextFreeSlot(input: {
  from: string;
  timeZone: string;
  timesOfDay: readonly number[];
  lane: string;
  items: readonly QueueItem[];
  conflictWindowMinutes: number;
}): string | null {
  const { from, timeZone, timesOfDay, lane, items, conflictWindowMinutes } = input;
  const fromMs = Date.parse(from);
  const base = localParts(from, timeZone);
  const baseMs = Date.UTC(base.y, base.m - 1, base.d);
  const ordered = [...timesOfDay].sort((a, b) => a - b);
  const laneTimes = items
    .filter((item) => item.lane === lane)
    .map((item) => Date.parse(item.startsAt));
  for (let offset = 0; offset < 60; offset += 1) {
    const day = new Date(baseMs + offset * 86_400_000);
    for (const tod of ordered) {
      const candidate = wallToInstantMs(
        day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(),
        Math.floor(tod / 60), tod % 60, 0, 0,
        timeZone,
      );
      if (candidate <= fromMs) continue;
      if (laneTimes.some((at) => withinWindow(candidate, at, conflictWindowMinutes))) continue;
      return new Date(candidate).toISOString();
    }
  }
  return null;
}
