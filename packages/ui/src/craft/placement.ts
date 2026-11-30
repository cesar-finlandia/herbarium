// Viewport-aware placement of the help popover against its trigger.
// Binds design_documents/pipeline/specs/help-content.spec.md section 3
// (placement): candidates in order below-start, above-start, right, left,
// below-end; the first whose full box fits the viewport with a 12 px margin
// wins, otherwise the roomiest clamped inside. A 10 px notch on the trigger
// side points at the trigger. Under 640 px wide the popover is a bottom
// sheet and this function is not used.
export type HelpPlacement = "below-start" | "above-start" | "right" | "left" | "below-end";

export interface HelpAnchorRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface HelpPopoverSize {
  width: number;
  height: number;
}

export interface HelpViewport {
  width: number;
  height: number;
}

export interface HelpPosition {
  top: number;
  left: number;
  placement: HelpPlacement;
}

export const HELP_MARGIN = 12;
export const HELP_GAP = 10;
const MIN_WIDTH = 272;

export function placePopover(
  trigger: HelpAnchorRect,
  popover: HelpPopoverSize,
  viewport: HelpViewport,
  gap = HELP_GAP,
): HelpPosition {
  const margin = HELP_MARGIN;
  const width = Math.min(Math.max(popover.width, MIN_WIDTH), viewport.width - margin * 2);
  const height = Math.min(Math.max(popover.height, 0), viewport.height - margin * 2);
  const clampTop = (top: number) => Math.min(Math.max(top, margin), Math.max(margin, viewport.height - height - margin));
  const clampLeft = (left: number) => Math.min(Math.max(left, margin), Math.max(margin, viewport.width - width - margin));
  const fits = (top: number, left: number) =>
    top >= margin &&
    left >= margin &&
    top + height <= viewport.height - margin &&
    left + width <= viewport.width - margin;
  const candidates: HelpPosition[] = [
    { placement: "below-start", top: trigger.bottom + gap, left: trigger.left },
    { placement: "above-start", top: trigger.top - gap - height, left: trigger.left },
    { placement: "right", top: trigger.top, left: trigger.right + gap },
    { placement: "left", top: trigger.top, left: trigger.left - gap - width },
    { placement: "below-end", top: trigger.bottom + gap, left: trigger.right - width },
  ];
  for (const candidate of candidates) {
    if (fits(candidate.top, candidate.left)) return candidate;
  }
  // None fits: the roomiest candidate, clamped inside the viewport.
  let best = candidates[0]!;
  let bestArea = -1;
  for (const candidate of candidates) {
    const visibleWidth =
      Math.min(candidate.left + width, viewport.width - margin) - Math.max(candidate.left, margin);
    const visibleHeight =
      Math.min(candidate.top + height, viewport.height - margin) - Math.max(candidate.top, margin);
    const area = Math.max(0, visibleWidth) * Math.max(0, visibleHeight);
    if (area > bestArea) {
      bestArea = area;
      best = candidate;
    }
  }
  return { placement: best.placement, top: clampTop(best.top), left: clampLeft(best.left) };
}
