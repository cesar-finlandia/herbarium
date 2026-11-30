// The filter bar of the dashboard kit: one quiet row of controls above the
// data, a result sentence and a strip of named saved views. Binds KB-FIL-04.
// Every visible word arrives through `labels`; the kit adds none.
"use client";
import * as React from "react";
import { Icon } from "./Icon";
import type { FilterField, FilterState, SavedView, ViewRefusal } from "./filter-model";

export interface FilterBarLabels {
  fields: Readonly<Record<string, string>>;      // visible name per field id
  options: Readonly<Record<string, Readonly<Record<string, string>>>>;   // visible word per field id and option value
  all: string; clear: string;                    // the "no condition" choice and the clear button
  from: string; to: string;
  results: string;                               // contains {shown} and {total}
  views: string; saveView: string; viewName: string; apply: string; remove: string;
  refusals: Readonly<Record<'name_empty' | 'name_taken' | 'too_many', string>>;
}

export interface FilterBarProps<Row> {
  fields: readonly FilterField<Row>[]; state: FilterState; onChange: (next: FilterState) => void;
  shown: number; total: number; labels: FilterBarLabels;
  views: readonly SavedView[]; onSaveView: (name: string) => void; onApplyView: (id: string) => void; onRemoveView: (id: string) => void;
  viewRefusal?: ViewRefusal | null;
}

function isActive<Row>(field: FilterField<Row>, state: FilterState): boolean {
  const value = (state as Record<string, unknown>)[field.id];
  if (value === undefined || value === null) return false;
  if (field.kind === 'text' || field.kind === 'select') {
    return typeof value === 'string' && value !== '';
  }
  if (field.kind === 'multi') {
    return Array.isArray(value) && value.length > 0;
  }
  if (typeof value === 'object' && !Array.isArray(value)) {
    const range = value as { from?: unknown; to?: unknown };
    return (typeof range.from === 'string' && range.from !== '')
      || (typeof range.to === 'string' && range.to !== '');
  }
  return false;
}

function instantToDate(value: string | null | undefined): string {
  if (typeof value !== 'string' || value === '') return '';
  if (Number.isNaN(Date.parse(value))) return '';
  return new Date(Date.parse(value)).toISOString().slice(0, 10);
}

function dateToInstant(date: string, endOfDay: boolean): string | null {
  if (date === '') return null;
  return endOfDay ? `${date}T23:59:59.999Z` : `${date}T00:00:00.000Z`;
}

export function FilterBar<Row>(props: FilterBarProps<Row>): JSX.Element {
  const {
    fields, state, onChange, shown, total, labels,
    views, onSaveView, onApplyView, onRemoveView, viewRefusal,
  } = props;
  const [draft, setDraft] = React.useState("");
  const values = state as Record<string, unknown>;
  const hasActive = fields.some((field) => isActive(field, state));
  const sentence = labels.results
    .replace("{shown}", String(shown))
    .replace("{total}", String(total));

  const setValue = (id: string, value: string | readonly string[] | { from: string | null; to: string | null }): void => {
    onChange({ ...(state as Record<string, unknown>), [id]: value } as FilterState);
  };

  return (
    <section className="dash-filters" aria-label={labels.views}>
      <div className="dash-filters-row">
        {fields.map((field) => {
          const name = labels.fields[field.id] ?? field.id;
          const current = values[field.id];
          if (field.kind === 'text') {
            return (
              <label key={field.id} className="dash-filters-field">
                <Icon name="search" size={16} />
                <input
                  type="search"
                  aria-label={name}
                  value={typeof current === 'string' ? current : ''}
                  onChange={(event) => setValue(field.id, event.target.value)}
                />
              </label>
            );
          }
          if (field.kind === 'select') {
            const words = labels.options[field.id] ?? {};
            return (
              <label key={field.id} className="dash-filters-field">
                <span className="dash-filters-label">{name}</span>
                <select
                  aria-label={name}
                  value={typeof current === 'string' ? current : ''}
                  onChange={(event) => setValue(field.id, event.target.value)}
                >
                  <option value="">{labels.all}</option>
                  {(field.options ?? []).map((option) => (
                    <option key={option} value={option}>{words[option] ?? option}</option>
                  ))}
                </select>
              </label>
            );
          }
          if (field.kind === 'multi') {
            const words = labels.options[field.id] ?? {};
            const chosen = new Set(
              Array.isArray(current) ? current.map(String) : typeof current === 'string' ? [current] : [],
            );
            return (
              <div key={field.id} role="group" aria-label={name} className="dash-filters-field">
                {(field.options ?? []).map((option) => {
                  const pressed = chosen.has(option);
                  const next = pressed
                    ? [...chosen].filter((value) => value !== option)
                    : [...chosen, option];
                  return (
                    <button
                      key={option}
                      type="button"
                      className="dash-filters-option"
                      aria-pressed={pressed}
                      onClick={() => setValue(field.id, next)}
                    >
                      {words[option] ?? option}
                    </button>
                  );
                })}
              </div>
            );
          }
          const range = (typeof current === 'object' && current !== null && !Array.isArray(current)
            ? current as { from: string | null; to: string | null }
            : { from: null, to: null });
          return (
            <div key={field.id} role="group" aria-label={name} className="dash-filters-field">
              <label className="dash-filters-label">
                {labels.from}
                <input
                  type="date"
                  aria-label={`${name}, ${labels.from}`}
                  value={instantToDate(range.from)}
                  onChange={(event) => setValue(field.id, {
                    from: dateToInstant(event.target.value, false),
                    to: range.to,
                  })}
                />
              </label>
              <label className="dash-filters-label">
                {labels.to}
                <input
                  type="date"
                  aria-label={`${name}, ${labels.to}`}
                  value={instantToDate(range.to)}
                  onChange={(event) => setValue(field.id, {
                    from: range.from,
                    to: dateToInstant(event.target.value, true),
                  })}
                />
              </label>
            </div>
          );
        })}
        <p className="dash-filters-count" aria-live="polite">{sentence}</p>
        {hasActive ? (
          <button type="button" className="dash-filters-clear" onClick={() => onChange({})}>
            {labels.clear}
          </button>
        ) : null}
      </div>
      <div className="dash-filters-views">
        <span className="dash-filters-label">{labels.views}</span>
        <ul>
          {views.map((view) => (
            <li key={view.id}>
              <button type="button" className="dash-filters-view" onClick={() => onApplyView(view.id)}>
                {view.name}
              </button>
              <button
                type="button"
                className="dash-filters-remove"
                aria-label={labels.remove}
                onClick={() => onRemoveView(view.id)}
              >
                <Icon name="close" size={16} />
              </button>
            </li>
          ))}
        </ul>
        <form
          className="dash-filters-save"
          onSubmit={(event) => {
            event.preventDefault();
            onSaveView(draft);
            setDraft("");
          }}
        >
          <input
            aria-label={labels.viewName}
            placeholder={labels.viewName}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <button type="submit">
            <Icon name="plus" size={16} />
            {labels.saveView}
          </button>
        </form>
        {viewRefusal !== undefined && viewRefusal !== null ? (
          <p className="dash-filters-refusal">{labels.refusals[viewRefusal]}</p>
        ) : null}
      </div>
    </section>
  );
}
