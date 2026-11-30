// The help popover: a small document in a portal window.
// Binds design_documents/pipeline/specs/help-content.spec.md sections 3-4.
// Lives on the help layer (document.body), never inside a card, so no
// clipping ancestor can cut it. Opens on the trigger, closes on Escape, an
// outside pointer, focus leaving the plate, the close button, or the trigger
// leaving the viewport, and returns focus to the trigger. Never traps focus;
// never moves focus outside its own plate.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { CSSProperties, JSX } from "react";
import type { HelpDoc } from "./help-types";
import { isIdentifierTerm } from "./help-limits";
import { placePopover } from "./placement";
import type { HelpPosition } from "./placement";
import { HelpRich } from "./HelpRich";

export interface HelpPopoverProps {
  doc: HelpDoc;
  regionId: string;
  anchor: HTMLElement | null;
  open: boolean;
  onClose: () => void;
}

export type HelpSizeClass = "s" | "m" | "l";

const FALLBACK_SIZE = { width: 368, height: 200 };

/** Width from content (spec §3.2): lead + all items + good + watch. */
export function helpSizeClass(doc: HelpDoc): HelpSizeClass {
  let chars = doc.lead.length + (doc.good ?? "").length + (doc.watch ?? "").length;
  for (const section of doc.sections ?? []) {
    for (const item of section.items) chars += item.text.length + (item.term ?? "").length;
  }
  if (chars <= 220) return "s";
  if (chars <= 520) return "m";
  return "l";
}

function sizeKey(sizeClass: HelpSizeClass): string {
  return `k-help-size-${sizeClass}`;
}

function readStoredSize(sizeClass: HelpSizeClass): { width: number; height: number } | null {
  try {
    const raw = sessionStorage.getItem(sizeKey(sizeClass));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { width?: unknown; height?: unknown };
    if (typeof parsed.width === "number" && typeof parsed.height === "number") {
      return { width: parsed.width, height: parsed.height };
    }
  } catch {
    /* private mode or no stored size: fall back to the content width */
  }
  return null;
}

export function HelpPopover({ doc, regionId, anchor, open, onClose }: HelpPopoverProps): JSX.Element | null {
  const panelRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef(0);
  const [position, setPosition] = useState<HelpPosition>({ top: 8, left: 8, placement: "below-start" });
  const [sheet, setSheet] = useState(false);
  const [sizeClass] = useState<HelpSizeClass>(() => helpSizeClass(doc));
  const [customSize, setCustomSize] = useState<{ width: number; height: number } | null>(null);
  const [moreBelow, setMoreBelow] = useState(false);
  const titleId = `k-help-title-${regionId}`;

  const updateFade = useCallback(() => {
    const body = bodyRef.current;
    if (!body) return;
    setMoreBelow(body.scrollHeight - body.scrollTop - body.clientHeight > 4);
  }, []);

  const reposition = useCallback(() => {
    const node = panelRef.current;
    if (!node || typeof document === "undefined") return;
    const viewport = { width: document.documentElement.clientWidth, height: document.documentElement.clientHeight };
    if (viewport.width < 640) {
      setSheet(true);
      return;
    }
    setSheet(false);
    const measured = node.getBoundingClientRect();
    const size =
      measured.width > 0 && measured.height > 0
        ? { width: measured.width, height: measured.height }
        : FALLBACK_SIZE;
    const rect = anchor?.getBoundingClientRect();
    if (!rect || (rect.left === 0 && rect.top === 0 && rect.bottom === 0)) {
      setPosition({ top: 8, left: 8, placement: "below-start" });
      return;
    }
    setPosition(placePopover(rect, size, viewport));
  }, [anchor]);

  const schedule = useCallback(
    (work: () => void) => {
      if (rafRef.current !== 0) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = 0;
        work();
      });
    },
    [],
  );

  useLayoutEffect(() => {
    if (!open) return;
    setCustomSize(readStoredSize(helpSizeClass(doc)));
    reposition();
    updateFade();
  }, [open, anchor, doc, reposition, updateFade]);

  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const node = panelRef.current;
    node?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (node && target && !node.contains(target) && !(anchor && anchor.contains(target))) onClose();
    };
    const onView = () => {
      const rect = anchor?.getBoundingClientRect();
      if (rect && (rect.bottom < 0 || rect.top > window.innerHeight || rect.right < 0 || rect.left > window.innerWidth)) {
        onClose();
        return;
      }
      schedule(reposition);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer, true);
    window.addEventListener("resize", onView);
    window.addEventListener("scroll", onView, true);
    return () => {
      if (rafRef.current !== 0) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("resize", onView);
      window.removeEventListener("scroll", onView, true);
      const active = document.activeElement;
      if (!active || active === document.body || (node && node.contains(active))) anchor?.focus?.();
    };
  }, [open, anchor, onClose, reposition, schedule]);

  useEffect(() => {
    if (!open) return;
    const node = panelRef.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    let timer = 0;
    const observer = new ResizeObserver(() => {
      // F-43-50 H2: the doc can arrive after the first placement (fonts, async
      // guide host), so a content size change re-seats the popover in the
      // viewport instead of leaving it outside.
      schedule(reposition);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        try {
          const rect = node.getBoundingClientRect();
          sessionStorage.setItem(sizeKey(sizeClass), JSON.stringify({ width: rect.width, height: rect.height }));
        } catch {
          /* private mode: the size simply is not remembered */
        }
        updateFade();
      }, 250);
    });
    observer.observe(node);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, [open, sizeClass, updateFade, reposition, schedule]);

  if (!open || typeof document === "undefined") return null;

  const handleBlur = (event: React.FocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget as Node | null;
    if (next && panelRef.current?.contains(next)) return;
    if (next && anchor?.contains(next)) return;
    onClose();
  };

  const rect = anchor?.getBoundingClientRect();
  const style: CSSProperties & { [key: string]: string | number | undefined } =
    sheet || !rect
      ? {}
      : {
          top: position.top,
          left: position.left,
          ...(position.placement === "below-start" || position.placement === "above-start"
            ? { "--notch-x": `${Math.min(Math.max(rect.left + (rect.right - rect.left) / 2 - position.left, 18), 440)}px` }
            : {}),
          ...(position.placement === "right" || position.placement === "left"
            ? { "--notch-y": `${Math.min(Math.max(rect.top + (rect.bottom - rect.top) / 2 - position.top, 18), 440)}px` }
            : {}),
          ...(customSize ? { width: customSize.width, height: customSize.height } : {}),
        };

  const sections = doc.sections ?? [];

  return createPortal(
    <div
      ref={panelRef}
      className={`k-help-pop k-help-${sizeClass}${sheet ? " k-help-sheet" : ""}`}
      role="dialog"
      aria-labelledby={titleId}
      data-help-popover
      data-help-for={regionId}
      data-help-size={sizeClass}
      data-placement={sheet ? "sheet" : position.placement}
      tabIndex={-1}
      onBlur={handleBlur}
      style={style}
    >
      <div className="k-help-head">
        <span className="k-help-plate" aria-hidden="true">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <circle cx="12" cy="12" r="10" />
            <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
            <path d="M12 17h.01" />
          </svg>
        </span>
        <span className="k-help-title" id={titleId}>
          <HelpRich text={doc.title} />
        </span>
        <button type="button" className="k-help-close" aria-label="Close help" onClick={onClose}>
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      <div className="k-help-body" ref={bodyRef} onScroll={updateFade}>
        <p className="k-help-lead">
          <HelpRich text={doc.lead} />
        </p>
        {sections.map((section, index) => {
          const List = section.ordered ? "ol" : "ul";
          return (
            <div className="k-help-section" key={index}>
              <h3 className="k-help-h">
                <HelpRich text={section.heading} />
              </h3>
              <List className="k-help-list">
                {section.items.map((item, itemIndex) => (
                  <li
                    className={`k-help-item${item.term !== undefined ? " k-help-defined" : ""}`}
                    key={itemIndex}
                  >
                    {item.term !== undefined ? (
                      <>
                        {isIdentifierTerm(item.term) ? (
                          <code className="k-help-term">
                            <HelpRich text={item.term} />
                          </code>
                        ) : (
                          <span className="k-help-term">
                            <HelpRich text={item.term} />
                          </span>
                        )}
                        <span className="k-help-text">
                          <HelpRich text={item.text} />
                        </span>
                      </>
                    ) : (
                      <HelpRich text={item.text} />
                    )}
                  </li>
                ))}
              </List>
            </div>
          );
        })}
        {doc.good !== undefined && (
          <p className="k-help-good">
            <svg className="k-help-callout-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
              <circle cx="8" cy="8" r="6.5" />
              <path d="M5.2 8.2 7.3 10.3 10.9 6" />
            </svg>
            <HelpRich text={doc.good} />
          </p>
        )}
        {doc.watch !== undefined && (
          <p className="k-help-watch">
            <svg className="k-help-callout-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
              <path d="M8 2.2 14.8 13.5H1.2Z" />
              <path d="M8 6.2v3.4" />
              <path d="M8 11.8h.01" />
            </svg>
            <HelpRich text={doc.watch} />
          </p>
        )}
        {(doc.keys ?? []).map((row, index) => (
          <div className="k-help-keys" key={index}>
            <span className="k-help-chips">
              {row.keys.map((key) => (
                <kbd className="k-help-kbd" key={key}>
                  {key}
                </kbd>
              ))}
            </span>
            <span className="k-help-does">
              <HelpRich text={row.does} />
            </span>
          </div>
        ))}
        {doc.more !== undefined && (
          <a className="k-help-more" href={doc.more.href}>
            <HelpRich text={doc.more.label} />
            {doc.more.href.startsWith("http") ? (
              <svg className="k-help-external" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                <path d="M6.5 3.5H3.5v9h9V9.5" />
                <path d="M9.5 3.5h3v3" />
                <path d="M12.3 3.7 7.5 8.5" />
              </svg>
            ) : null}
          </a>
        )}
        <span className="k-help-fade" data-more={moreBelow ? "true" : "false"} aria-hidden="true" />
      </div>
    </div>,
    document.body,
  );
}
