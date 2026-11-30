// The pure filter model of the dashboard kit: narrowing rows by field
// conditions, the URL query-string round trip and named saved views.
// Binds KB-FIL-01 to KB-FIL-03. No React, no browser: every function is a
// pure function of its input.
export type FilterKind = 'text' | 'select' | 'multi' | 'dateRange';

export interface FilterField<Row> {
  id: string;                                   // /^[a-z][a-z0-9_]{0,31}$/
  kind: FilterKind;
  /** text: the haystack string; select: one value; multi: the row's values; dateRange: an ISO-8601 instant. null means the row has no value. */
  read: (row: Row) => string | readonly string[] | null;
  options?: readonly string[];                  // allowed values for select and multi (shown as choices)
}

/** ISO instants, inclusive. A null side means that side is open. */
export type DateRangeValue = { from: string | null; to: string | null };

export type FilterState = Readonly<Record<string, string | readonly string[] | DateRangeValue>>;

export interface SavedView { id: string; name: string; state: FilterState }

function isRange(value: unknown): value is DateRangeValue {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  const from = record.from;
  const to = record.to;
  return (typeof from === 'string' || from === null) && (typeof to === 'string' || to === null);
}

function sideActive(side: string | null): boolean {
  return typeof side === 'string' && side !== '';
}

function textCondition<Row>(field: FilterField<Row>, needle: string): (row: Row) => boolean {
  const wanted = needle.trim().toLowerCase();
  return (row: Row): boolean => {
    const raw = field.read(row);
    if (raw === null || raw === undefined) return false;
    const haystack = Array.isArray(raw) ? raw.map(String).join(',') : String(raw);
    return haystack.toLowerCase().includes(wanted);
  };
}

function selectCondition<Row>(field: FilterField<Row>, wanted: string): (row: Row) => boolean {
  return (row: Row): boolean => {
    const raw = field.read(row);
    if (raw === null || raw === undefined) return false;
    if (Array.isArray(raw)) return raw.map(String).includes(wanted);
    return String(raw) === wanted;
  };
}

function multiCondition<Row>(field: FilterField<Row>, wanted: readonly string[]): (row: Row) => boolean {
  const set = new Set(wanted.map(String));
  return (row: Row): boolean => {
    const raw = field.read(row);
    if (raw === null || raw === undefined) return false;
    const values = Array.isArray(raw) ? raw.map(String) : [String(raw)];
    return values.some((value) => set.has(value));
  };
}

function rangeCondition<Row>(field: FilterField<Row>, range: DateRangeValue): (row: Row) => boolean {
  const from = sideActive(range.from) ? Date.parse(range.from as string) : NaN;
  const to = sideActive(range.to) ? Date.parse(range.to as string) : NaN;
  const hasFrom = !Number.isNaN(from);
  const hasTo = !Number.isNaN(to);
  return (row: Row): boolean => {
    const raw = field.read(row);
    if (raw === null || raw === undefined) return false;
    const instant = Date.parse(Array.isArray(raw) ? String(raw[0]) : String(raw));
    if (Number.isNaN(instant)) return false;
    if (hasFrom && instant < from) return false;
    if (hasTo && instant > to) return false;
    return true;
  };
}

/** text: case-insensitive substring of the trimmed value (empty string = no condition). select: equality (empty string = no condition).
 *  multi: the row has at least one of the chosen values (empty array = no condition). dateRange: from <= value <= to by instant; a row with null value fails an active range. Unknown field ids in the state are ignored. */
export function applyFilters<Row>(
  rows: readonly Row[],
  fields: readonly FilterField<Row>[],
  state: FilterState,
): Row[] {
  const conditions: Array<(row: Row) => boolean> = [];
  for (const field of fields) {
    const value = (state as Record<string, unknown>)[field.id];
    if (value === undefined) continue;
    if (field.kind === 'text') {
      if (typeof value !== 'string' || value.trim() === '') continue;
      conditions.push(textCondition(field, value));
    } else if (field.kind === 'select') {
      if (typeof value !== 'string' || value === '') continue;
      conditions.push(selectCondition(field, value));
    } else if (field.kind === 'multi') {
      const wanted = Array.isArray(value) ? value : typeof value === 'string' ? [value] : null;
      if (wanted === null || wanted.length === 0) continue;
      conditions.push(multiCondition(field, wanted.map(String)));
    } else {
      if (!isRange(value)) continue;
      if (!sideActive(value.from) && !sideActive(value.to)) continue;
      conditions.push(rangeCondition(field, value));
    }
  }
  if (conditions.length === 0) return [...rows];
  return rows.filter((row) => conditions.every((holds) => holds(row)));
}

function encode(value: string): string {
  return encodeURIComponent(value);
}

function decodeOne(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

/** Stable: keys sorted by field id; text and select as id=value; multi as id=a,b (values sorted, commas in values percent-encoded); dateRange as id=from..to (empty side left empty). Empty conditions are omitted. Returns the query string without a leading '?'. */
export function serializeFilters(
  fields: readonly FilterField<unknown>[],
  state: FilterState,
): string {
  const ids = fields.map((field) => field.id).sort();
  const byId = new Map(fields.map((field) => [field.id, field]));
  const pairs: string[] = [];
  for (const id of ids) {
    const field = byId.get(id);
    if (field === undefined) continue;
    const value = (state as Record<string, unknown>)[id];
    if (value === undefined) continue;
    if (field.kind === 'text' || field.kind === 'select') {
      if (typeof value !== 'string' || value === '') continue;
      pairs.push(`${id}=${encode(value)}`);
    } else if (field.kind === 'multi') {
      const wanted = Array.isArray(value) ? value.map(String) : typeof value === 'string' ? [value] : [];
      if (wanted.length === 0) continue;
      pairs.push(`${id}=${[...wanted].sort().map(encode).join(',')}`);
    } else {
      if (!isRange(value)) continue;
      const from = sideActive(value.from) ? (value.from as string) : '';
      const to = sideActive(value.to) ? (value.to as string) : '';
      if (from === '' && to === '') continue;
      pairs.push(`${id}=${from === '' ? '' : encode(from)}..${to === '' ? '' : encode(to)}`);
    }
  }
  return pairs.join('&');
}

/** Inverse of serializeFilters. Unknown ids, values not in `options`, and malformed ranges are dropped. */
export function parseFilters(
  fields: readonly FilterField<unknown>[],
  query: string,
): FilterState {
  const byId = new Map(fields.map((field) => [field.id, field]));
  const out: Record<string, string | readonly string[] | DateRangeValue> = {};
  const source = query.startsWith('?') ? query.slice(1) : query;
  if (source === '') return out;
  for (const pair of source.split('&')) {
    const cut = pair.indexOf('=');
    if (cut < 0) continue;
    const id = pair.slice(0, cut);
    const raw = pair.slice(cut + 1);
    const field = byId.get(id);
    if (field === undefined || id === '') continue;
    if (field.kind === 'text') {
      const value = decodeOne(raw);
      if (value === null || value === '') continue;
      out[id] = value;
    } else if (field.kind === 'select') {
      const value = decodeOne(raw);
      if (value === null || value === '') continue;
      if (field.options !== undefined && !field.options.includes(value)) continue;
      out[id] = value;
    } else if (field.kind === 'multi') {
      if (raw === '') continue;
      const values: string[] = [];
      let bad = false;
      for (const part of raw.split(',')) {
        const value = decodeOne(part);
        if (value === null) { bad = true; break; }
        if (value === '') continue;
        if (field.options !== undefined && !field.options.includes(value)) continue;
        values.push(value);
      }
      if (bad || values.length === 0) continue;
      out[id] = values;
    } else {
      const cut2 = raw.indexOf('..');
      if (cut2 < 0) continue;
      const fromRaw = raw.slice(0, cut2);
      const toRaw = raw.slice(cut2 + 2);
      const from = fromRaw === '' ? null : decodeOne(fromRaw);
      const to = toRaw === '' ? null : decodeOne(toRaw);
      if (from === null && fromRaw !== '') continue;
      if (to === null && toRaw !== '') continue;
      if (from === null && to === null) continue;
      if (from !== null && Number.isNaN(Date.parse(from))) continue;
      if (to !== null && Number.isNaN(Date.parse(to))) continue;
      out[id] = { from, to };
    }
  }
  return out;
}

export const MAX_SAVED_VIEWS: 20 = 20;

export type ViewRefusal = 'name_empty' | 'name_taken' | 'too_many';

/** name is trimmed, 1 to 60 characters, unique ignoring case. */
export function addView(
  views: readonly SavedView[],
  name: string,
  state: FilterState,
  id: string,
): { ok: true; views: SavedView[] } | { ok: false; reason: ViewRefusal } {
  const trimmed = name.trim().slice(0, 60);
  if (trimmed === '') return { ok: false, reason: 'name_empty' };
  if (views.some((view) => view.name.toLowerCase() === trimmed.toLowerCase())) {
    return { ok: false, reason: 'name_taken' };
  }
  if (views.length >= MAX_SAVED_VIEWS) return { ok: false, reason: 'too_many' };
  return { ok: true, views: [...views, { id, name: trimmed, state }] };
}

export function removeView(views: readonly SavedView[], id: string): SavedView[] {
  return views.filter((view) => view.id !== id);
}
