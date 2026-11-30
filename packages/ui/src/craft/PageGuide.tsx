"use client";
// "How it works": the tutorial that belongs to one page (specs/page-usability.spec.md PU1 to PU3). The button sits beside the page's title and
// opens a guide in the look of the help popovers: an overview, a clickable contents list, one section per panel of the page and a step-by-step
// use case. A page with no guide shows no button. A page that draws no title of its own gets one, so the button never lands inside a widget header.
import * as React from "react";
import { createPortal } from "react-dom";
import { HelpRich } from "./HelpRich";
import type { HelpDoc } from "./help-types";
import type { PageGuideItem, PageGuideSection, PageGuide, Placement } from "./page-guide-types";

const USE_CASE_ID = "use-case";
const OVERVIEW_ID = "overview";

function Icon(props: { kind: "help" | "check" | "warn" | "close" }): JSX.Element {
  const paths = {
    help: <><circle cx="8" cy="8" r="6.5" /><path d="M6.2 6.2a1.9 1.9 0 1 1 2.6 1.8c-.5.3-.8.6-.8 1.2" /><path d="M8 11.6h.01" /></>,
    check: <><circle cx="8" cy="8" r="6.5" /><path d="M5.2 8.2 7.3 10.3 10.9 6" /></>,
    warn: <><path d="M8 2.2 14.8 13.5H1.2Z" /><path d="M8 6.2v3.4" /><path d="M8 11.8h.01" /></>,
    close: <><path d="M3.5 3.5 12.5 12.5" /><path d="M12.5 3.5 3.5 12.5" /></>,
  };
  return <svg className="pg-ic" viewBox="0 0 16 16" aria-hidden="true" focusable="false">{paths[props.kind]}</svg>;
}

function Section(props: { section: PageGuideSection }): JSX.Element {
  const { section } = props;
  return (
    <section className="pg-section" id={`pg-${section.id}`} aria-labelledby={`pg-${section.id}-h`}>
      <h3 className="pg-h" id={`pg-${section.id}-h`}>{section.title}</h3>
      <p className="pg-p"><HelpRich text={section.body} /></p>
      {section.items === undefined ? null : (
        <ul className="pg-items">
          {section.items.map((item, index) => (
            <li key={index} className={item.term === undefined ? "pg-item" : "pg-item pg-defined"}>
              {item.term === undefined ? null : <span className="pg-term">{item.term}</span>}
              <span className="pg-text"><HelpRich text={item.text} /></span>
            </li>
          ))}
        </ul>
      )}
      {section.good === undefined ? null : (
        <p className="pg-callout pg-good"><Icon kind="check" /><span><HelpRich text={section.good} /></span></p>
      )}
      {section.watch === undefined ? null : (
        <p className="pg-callout pg-watch"><Icon kind="warn" /><span><HelpRich text={section.watch} /></span></p>
      )}
    </section>
  );
}

// The widgets of a page are described by the help they already carry, so the guide and the widgets never disagree.
// The ones at the top of the page and the ones in "More numbers" at its foot are listed apart; hidden ones are not drawn, so they are not described.
export function sectionsOf(guide: PageGuide, regions: Record<string, HelpDoc>, placementOf: (id: string) => Placement): PageGuideSection[] {
  const prefixes = guide.widgets ?? [];
  if (prefixes.length === 0) return guide.sections;
  const entries = Object.entries(regions).filter(([id]) => prefixes.some((prefix) => id.startsWith(`${prefix}-`)));
  const itemsOf = (where: "top" | "bottom"): PageGuideItem[] => entries
    .filter(([id]) => placementOf(id) === where)
    .map(([, doc]) => ({
      term: doc.title,
      text: `${doc.lead}${doc.good === undefined ? "" : ` **Healthy:** ${doc.good}`}${doc.watch === undefined ? "" : ` **Watch:** ${doc.watch}`}`,
    }));
  const top = itemsOf("top");
  const bottom = itemsOf("bottom");
  const out: PageGuideSection[] = [];
  if (top.length > 0) {
    out.push({ id: "cards", title: "The cards at the top", body: "The cards read from your real records. Each one has a ? button with the same explanation as here.", items: top });
  }
  out.push(...guide.sections);
  if (bottom.length > 0) {
    out.push({ id: "more-numbers", title: "More numbers", body: "At the foot of the page, closed until you open it. These change fewer decisions, so they wait out of the way.", items: bottom });
  }
  return out;
}

function Guide(props: { guide: PageGuide; regions: Record<string, HelpDoc>; placementOf: (id: string) => Placement; onClose: () => void; onTakeTour?: (() => void) | undefined }): JSX.Element {
  const { guide, regions, placementOf, onClose, onTakeTour } = props;
  const panelRef = React.useRef<HTMLDivElement>(null);
  const bodyRef = React.useRef<HTMLDivElement>(null);
  const [active, setActive] = React.useState(OVERVIEW_ID);
  const sections = React.useMemo(() => sectionsOf(guide, regions, placementOf), [guide, regions, placementOf]);
  const toc = [
    { id: OVERVIEW_ID, label: "Overview" },
    ...sections.map((section) => ({ id: section.id, label: section.title })),
    { id: USE_CASE_ID, label: `Use case: ${guide.useCase.title}` },
  ];
  React.useEffect(() => {
    panelRef.current?.focus();
    const previous = document.activeElement as HTMLElement | null;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") { onClose(); return; }
      if (event.key !== "Tab" || panelRef.current === null) return;
      const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>("button, a[href]"))
        .filter((el) => !el.hasAttribute("disabled") && el.offsetParent !== null);
      const first = items[0];
      const last = items[items.length - 1];
      if (first === undefined || last === undefined) return;
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    const lock = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = lock;
      previous?.focus();
    };
  }, [onClose]);
  // The contents list follows the reader: the section nearest the top of the body is the current one.
  React.useEffect(() => {
    const body = bodyRef.current;
    if (body === null || typeof IntersectionObserver === "undefined") return;
    const seen = new Map<string, number>();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const id = (entry.target as HTMLElement).dataset.pgId ?? "";
        if (entry.isIntersecting) seen.set(id, entry.boundingClientRect.top); else seen.delete(id);
      }
      const first = [...seen.entries()].sort((a, b) => a[1] - b[1])[0];
      if (first !== undefined) setActive(first[0]);
    }, { root: body, rootMargin: "0px 0px -70% 0px", threshold: 0 });
    body.querySelectorAll<HTMLElement>("[data-pg-id]").forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);
  const jump = (id: string): void => {
    setActive(id);
    const target = bodyRef.current?.querySelector<HTMLElement>(`[data-pg-id="${id}"]`);
    target?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  };
  const { useCase } = guide;
  return (
    <div className="pg-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="pg-panel" role="dialog" aria-modal="true" aria-labelledby="pg-title" tabIndex={-1} ref={panelRef}>
        <div className="pg-head">
          <span className="pg-plate" aria-hidden="true"><Icon kind="help" /></span>
          <span className="pg-title" id="pg-title">How {guide.page} works</span>
          <button type="button" className="pg-close" aria-label="Close guide" onClick={onClose}><Icon kind="close" /></button>
        </div>
        <div className="pg-layout">
          <nav className="pg-toc" aria-label="Contents">
            <p className="pg-toc-title">Contents</p>
            <ol className="pg-toc-list">
              {toc.map((entry) => (
                <li key={entry.id}>
                  <button type="button" className="pg-toc-link" aria-current={active === entry.id ? "true" : undefined}
                    onClick={() => jump(entry.id)}>{entry.label}</button>
                </li>
              ))}
            </ol>
          </nav>
          <div className="pg-body" ref={bodyRef}>
            <div data-pg-id={OVERVIEW_ID} className="pg-block">
              <p className="pg-lead">{guide.lead}</p>
              {guide.overview.map((paragraph, index) => (
                <p className="pg-p" key={index}><HelpRich text={paragraph} /></p>
              ))}
            </div>
            {sections.map((section) => (
              <div key={section.id} data-pg-id={section.id} className="pg-block"><Section section={section} /></div>
            ))}
            <div data-pg-id={USE_CASE_ID} className="pg-block">
              <section className="pg-section" id="pg-use-case" aria-labelledby="pg-use-case-h">
                <h3 className="pg-h pg-h-big" id="pg-use-case-h">Use case: {useCase.title}</h3>
                <p className="pg-p"><strong>The goal.</strong> {useCase.goal}</p>
                {useCase.before === undefined ? null : <p className="pg-p"><strong>Before you start.</strong> <HelpRich text={useCase.before} /></p>}
                <ol className="pg-steps">
                  {useCase.steps.map((step, index) => (
                    <li className="pg-step" key={index}>
                      <span className="pg-num" aria-hidden="true">{index + 1}</span>
                      <div className="pg-step-body">
                        <p className="pg-do"><HelpRich text={step.do} /></p>
                        <p className="pg-expect"><span className="pg-expect-label">You should see</span> <HelpRich text={step.expect} /></p>
                      </div>
                    </li>
                  ))}
                </ol>
                <p className="pg-callout pg-good"><Icon kind="check" /><span><strong>Done when</strong> <HelpRich text={useCase.done} /></span></p>
              </section>
            </div>
          </div>
        </div>
        <div className="pg-foot">
          {onTakeTour === undefined ? null : (
            <button type="button" className="pg-btn" onClick={() => { onClose(); onTakeTour(); }}>Take the app tour</button>
          )}
          <button type="button" className="pg-btn pg-primary" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

// Finds where the button goes: right after the page's own h1. A page with no h1 gets one (the page's name, first in its main element).
function anchorOf(root: Element, title: string): Element | null {
  const own = root.querySelector("h1:not(.k-autotitle)");
  const auto = root.querySelector("h1.k-autotitle");
  if (own !== null) {
    auto?.remove();
    return own;
  }
  if (auto !== null) return auto;
  const main = root.querySelector("main") ?? root;
  const heading = document.createElement("h1");
  heading.className = "k-autotitle";
  heading.textContent = title;
  main.prepend(heading);
  return heading;
}

export interface PageGuideHostProps {
  /** The open route. */
  pathname: string;
  /** The product's guides: the guide of a route, or null when it has none (then no button is drawn). */
  guideFor: (pathname: string) => PageGuide | null;
  /** The help documents of the product's widgets, by region id, for the cards sections. */
  regions?: Record<string, HelpDoc>;
  /** Where each widget goes; absent means every widget is at the top. */
  placementOf?: (id: string) => Placement;
  /** CSS selector of the element that holds the page's content. Default: main. */
  rootSelector?: string;
  /** Adds a "Take the app tour" button to the guide's foot. */
  onTakeTour?: () => void;
}

const NO_REGIONS: Record<string, HelpDoc> = {};
const TOP = (): Placement => "top";

export function PageGuideHost(props: PageGuideHostProps): JSX.Element | null {
  const { pathname, guideFor, rootSelector = "main", onTakeTour } = props;
  const regions = props.regions ?? NO_REGIONS;
  const placementOf = props.placementOf ?? TOP;
  const guide = guideFor(pathname);
  const [slot, setSlot] = React.useState<HTMLElement | null>(null);
  const [open, setOpen] = React.useState(false);
  const close = React.useCallback(() => setOpen(false), []);
  React.useEffect(() => {
    setOpen(false);
    if (guide === null) { setSlot(null); return; }
    const root = document.querySelector(rootSelector);
    if (root === null) return;
    let current: HTMLElement | null = null;
    const attach = (): void => {
      const anchor = anchorOf(root, guide.page);
      if (anchor === null) return;
      if (current !== null && current.isConnected && current.previousElementSibling === anchor) return;
      current?.remove();
      current = document.createElement("span");
      current.className = "k-guide-slot";
      current.setAttribute("data-tutorial-step", "help");
      anchor.insertAdjacentElement("afterend", current);
      setSlot(current);
    };
    attach();
    let frame = 0;
    const observer = new MutationObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(attach);
    });
    observer.observe(root, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      current?.remove();
      setSlot(null);
    };
  }, [guide, pathname, rootSelector]);
  if (guide === null || slot === null) return null;
  return (
    <>
      {createPortal(
        <button type="button" className="pg-open" data-app-explainer aria-haspopup="dialog" aria-expanded={open}
          onClick={() => setOpen(true)}>
          <Icon kind="help" />How it works
        </button>, slot)}
      {open ? createPortal(<Guide guide={guide} regions={regions} placementOf={placementOf} onClose={close} onTakeTour={onTakeTour} />, document.body) : null}
    </>
  );
}
