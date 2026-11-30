// @vitest-environment jsdom
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
// The first-run tour of DP-UI WU-UI-06: the three anchors exist on the screens and the tour
// opens on step 1; the guide page lists every use case.
// Rendered with react-dom (no new test dependency).
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { FirstRunTour, GuidePage } from "@fp/ui/craft";
import { helpContent, REGION_HELP } from "./helpContent";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("herbarium tour", () => {
  it("the tour anchors exist on the screens", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root: Root = createRoot(host);
    await act(async () => {
      root.render(
        <>
          <main>
            <button type="button" data-tutorial-step="capture">
              Capture
            </button>
            <button type="button" data-tutorial-step="evidence">
              Evidence
            </button>
            <button type="button" data-tutorial-step="confirm">
              Confirm
            </button>
          </main>
          <FirstRunTour
            storageKey="herbarium.tour"
            steps={helpContent.tour}
            labels={helpContent.tourLabels}
            open
          />
        </>,
      );
    });
    for (const step of helpContent.tour) {
      expect(host.querySelector(`[data-tutorial-step="${step.id}"]`), step.id).not.toBeNull();
    }
    expect(host.textContent ?? "").toContain("Capture a specimen with two or more organs.");
    expect(host.textContent ?? "").toContain("Step 1 of 3");
    await act(async () => {
      root.unmount();
    });
  });

  it("the tour recovers when its anchors mount after the first paint (E2E-43 F-43-04/D1)", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root: Root = createRoot(host);
    await act(async () => {
      root.render(
        <FirstRunTour
          storageKey="herbarium.tour.late"
          steps={helpContent.tour}
          labels={helpContent.tourLabels}
          open
        />,
      );
    });
    // No anchor yet: the skip effect runs past every step, as on a lazily loaded page.
    expect(host.querySelector("[data-tutorial]")).toBeNull();
    await act(async () => {
      const anchor = document.createElement("button");
      anchor.setAttribute("data-tutorial-step", "capture");
      anchor.textContent = "Capture";
      host.append(anchor);
      // Let the MutationObserver fire and the state update flush.
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(host.querySelector("[data-tutorial]")).not.toBeNull();
    expect(host.textContent ?? "").toContain("Step 1 of 3");
    await act(async () => {
      root.unmount();
    });
  });

  it("the guide page lists every use case", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root: Root = createRoot(host);
    act(() => {
      root.render(
        <GuidePage
          title="Guide"
          intro="What each screen is for and the task it serves."
          sections={helpContent.guide}
        />,
      );
    });
    expect(helpContent.guide).toHaveLength(Object.keys(REGION_HELP).length);
    const regionIds = new Set(Object.keys(REGION_HELP));
    expect(helpContent.guide.map((section) => section.id).sort()).toEqual([...regionIds].sort());
    for (const section of helpContent.guide) {
      expect(regionIds.has(section.id), section.id).toBe(true);
      expect(host.textContent ?? "", section.id).toContain(section.goal);
    }
    act(() => {
      root.unmount();
    });
  });
});
