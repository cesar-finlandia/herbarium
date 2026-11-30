// The composer shell of the dashboard kit: a toolbar, an editor slot and a
// side slot with footer actions, per-destination character budgets and a
// labelled preview frame. Binds KB-CMP-02 to KB-CMP-04. Every visible word
// arrives through props; the kit adds none.
"use client";
import * as React from "react";
import { EmptyState } from "./Widget";
import type { BudgetResult } from "./composer-model";

export interface ComposerAction {
  id: string;
  label: string;
  variant: 'primary' | 'secondary';
  disabled?: boolean;
  onClick: () => void;
}

export interface ComposerShellProps {
  title: string;
  toolbar?: React.ReactNode;
  editor: React.ReactNode;
  side?: React.ReactNode;
  actions: readonly ComposerAction[];
  dirty: boolean;
  unsavedLabel: string;
}

export function ComposerShell(props: ComposerShellProps): JSX.Element {
  const { title, toolbar, editor, side, actions, dirty, unsavedLabel } = props;
  React.useEffect(() => {
    if (!dirty) return;
    const handler = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => {
      window.removeEventListener("beforeunload", handler);
    };
  }, [dirty]);
  return (
    <section className="dash-composer" aria-label={title}>
      {toolbar}
      <div className="dash-composer-grid">
        <div>{editor}</div>
        {side === undefined ? null : <aside>{side}</aside>}
      </div>
      <footer className="dash-composer-foot">
        {dirty ? <p role="status">{unsavedLabel}</p> : null}
        <div>
          {actions.map((action) => (
            <button
              key={action.id}
              type="button"
              data-variant={action.variant}
              disabled={action.disabled}
              onClick={action.onClick}
            >
              {action.label}
            </button>
          ))}
        </div>
      </footer>
    </section>
  );
}

export interface CharBudgetsProps {
  results: readonly BudgetResult[];
  names: Readonly<Record<string, string>>;
  counter: string;
  overWord: string;
}

export function CharBudgets(props: CharBudgetsProps): JSX.Element {
  const { results, names, counter, overWord } = props;
  return (
    <div className="dash-budgets">
      {results.map((result) => {
        const figure = counter
          .replace("{used}", String(result.used))
          .replace("{limit}", String(result.limit));
        const percent = result.limit <= 0 ? 0 : Math.min(100, (result.used / result.limit) * 100);
        const name = names[result.id] ?? result.id;
        return (
          <div key={result.id} className="dash-budget" data-over={result.over ? "true" : "false"}>
            <div>
              <span>{name}</span>
              <span>{figure}{result.over ? <span>{overWord}</span> : null}</span>
            </div>
            <div role="progressbar" aria-label={name} aria-valuemin={0} aria-valuemax={result.limit} aria-valuenow={result.used}>
              <span style={{ width: `${percent}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export interface PreviewFrameProps {
  title: string;
  tabs: readonly { id: string; label: string }[];
  activeId: string;
  onSelect: (id: string) => void;
  emptyLabel: string;
  children?: React.ReactNode;
}

export function PreviewFrame(props: PreviewFrameProps): JSX.Element {
  const { title, tabs, activeId, onSelect, emptyLabel, children } = props;
  const uid = React.useId();
  if (tabs.length === 0) {
    return (
      <section className="dash-preview" aria-label={title}>
        <h2>{title}</h2>
        <EmptyState art="empty-tray" text={emptyLabel} />
      </section>
    );
  }
  const activeIndex = tabs.findIndex((tab) => tab.id === activeId);
  const current = activeIndex < 0 ? 0 : activeIndex;
  const onKeyDown = (event: React.KeyboardEvent): void => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const next = event.key === "ArrowRight"
      ? tabs[(current + 1) % tabs.length]
      : tabs[(current - 1 + tabs.length) % tabs.length];
    if (next !== undefined) onSelect(next.id);
  };
  const active = tabs[current];
  return (
    <section className="dash-preview" aria-label={title}>
      <h2>{title}</h2>
      <div className="dash-preview-tabs" role="tablist" aria-label={title} onKeyDown={onKeyDown}>
        {tabs.map((tab, index) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`${uid}-${tab.id}`}
            aria-selected={index === current}
            aria-controls={`${uid}-panel`}
            tabIndex={index === current ? 0 : -1}
            onClick={() => onSelect(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${uid}-panel`} aria-labelledby={active === undefined ? undefined : `${uid}-${active.id}`} tabIndex={0}>
        {children}
      </div>
    </section>
  );
}
