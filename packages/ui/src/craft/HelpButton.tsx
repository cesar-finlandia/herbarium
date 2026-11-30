// The help glyph button: a 24 px SVG mark that opens the help popover.
// Binds design_documents/pipeline/specs/help-content.spec.md sections 2-3
// and the craft kit template section 5.6. The accessible label is always the
// doc subject; the popover renders the doc (never a bare paragraph).
//
// Callers that still pass `subject` + `text` get a short-form doc whose lead
// is that text. The text must stay within 140 characters: development builds
// throw on anything longer so the violation fails the build instead of
// shipping a clipped popover.
"use client";

// The circled question mark (plan decision 2 geometry): 24 px grid, 1.75
// stroke, round caps, no fill. `currentColor` lets the plate style the glyph."
import { useCallback, useRef, useState } from "react";
import type { JSX } from "react";
import type { HelpDoc } from "./help-types";
import { HelpPopover } from "./HelpPopover";

export type HelpButtonProps =
  | { regionId: string; doc: HelpDoc }
  | { regionId: string; doc?: undefined; subject: string; text: string };

function shortDoc(subject: string, text: string): HelpDoc {
  return { subject, title: subject.replace(/\?+\s*$/, ""), lead: text };
}

export function HelpButton(props: HelpButtonProps): JSX.Element {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const doc: HelpDoc =
    props.doc ??
    shortDoc(props.subject, (() => {
      if (props.text.length > 140 && process.env.NODE_ENV !== "production") {
        throw new Error(
          `HelpButton "${props.regionId}": legacy text is ${props.text.length} characters, over the 140-character limit; convert this region to a HelpDoc.`,
        );
      }
      return props.text;
    })());
  const close = useCallback(() => setOpen(false), []);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="k-help-btn"
        data-help={props.regionId}
        data-help-for={props.regionId}
        aria-label={doc.subject}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <circle cx="12" cy="12" r="10" />
          <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
          <path d="M12 17h.01" />
        </svg>
      </button>
      <HelpPopover doc={doc} regionId={props.regionId} anchor={triggerRef.current} open={open} onClose={close} />
    </>
  );
}
