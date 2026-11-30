"use client";
// Where a page's widgets go (specs/page-usability.spec.md PU4 and PU5). The parts of a page that help a person do the next thing take the best
// space; numbers that rarely change a decision wait in a closed section at the foot of the page; numbers that repeat a panel, or that
// no one acts on, are not drawn; and a card with nothing to show and nothing to do is not drawn either.
import * as React from "react";
import { createPortal } from "react-dom";
import { Bento } from "./Widget";

export type Placement = "top" | "bottom" | "hidden";

/** The minimum a widget must carry to be placed. */
export interface PlaceableWidget {
  id: string;
  type: string;
  state: string;
  title: string;
  hidden?: boolean | undefined;
  rows: { title: string }[];
}

export interface PlacementOptions {
  /** The product's table: the place of a widget id; a widget that is not listed goes to the top. */
  placement: (id: string) => Placement;
  /** True when an empty widget has an action (a link that fixes the emptiness); such a widget is still drawn. */
  hasAction?: (id: string) => boolean;
}

/** A widget worth drawing: not an empty card without an action, not a status that only repeats its own title. */
export function worthShowing(widget: PlaceableWidget, hasAction: (id: string) => boolean): boolean {
  if (widget.state === "empty" && !hasAction(widget.id)) return false;
  if (widget.type === "status" && widget.state === "ok") {
    const first = widget.rows[0];
    if (first === undefined || first.title === widget.title) return false;
  }
  return true;
}

/** Splits a page's widgets into the ones drawn with the page and the ones kept at its foot; the rest are dropped. */
export function splitWidgets<W extends PlaceableWidget>(widgets: W[], options: PlacementOptions): { top: W[]; bottom: W[] } {
  const hasAction = options.hasAction ?? (() => false);
  const shown = widgets.filter((widget) => widget.hidden !== true && options.placement(widget.id) !== "hidden" && worthShowing(widget, hasAction));
  return {
    top: shown.filter((widget) => options.placement(widget.id) === "top"),
    bottom: shown.filter((widget) => options.placement(widget.id) === "bottom"),
  };
}

/** The lower-value numbers of a page: a closed section kept at the very end of the page's main element (inline when there is none). */
export function MoreNumbers(props: { count: number; children: React.ReactNode; label?: string }): JSX.Element {
  const anchor = React.useRef<HTMLSpanElement>(null);
  const [slot, setSlot] = React.useState<HTMLElement | null>(null);
  const [inline, setInline] = React.useState(false);
  React.useEffect(() => {
    const main = anchor.current?.closest("main");
    if (main === null || main === undefined) { setInline(true); return; }
    const el = document.createElement("div");
    el.className = "k-more-slot";
    main.appendChild(el);
    setSlot(el);
    // A page renders its panels after its data arrives; the section moves to the end each time.
    const observer = new MutationObserver(() => {
      if (main.lastElementChild !== el) main.appendChild(el);
    });
    observer.observe(main, { childList: true });
    return () => { observer.disconnect(); el.remove(); setSlot(null); };
  }, []);
  const body = (
    <details className="k-more">
      <summary>{`${props.label ?? "More numbers"} (${props.count})`}</summary>
      <Bento>{props.children}</Bento>
    </details>
  );
  return (
    <>
      <span ref={anchor} hidden />
      {inline ? body : slot === null ? null : createPortal(body, slot)}
    </>
  );
}
