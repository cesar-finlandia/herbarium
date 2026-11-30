// @vitest-environment jsdom
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
// The contextual help of DP-UI WU-UI-05: every region has an entry, every entry names its
// subject for assistive technology, a page's How it works opens its own guide beside the
// title, and every doc stays within the limits of the help spec.
// Rendered with react-dom (no new test dependency).
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { HelpButton, PageGuideHost, checkHelpDoc } from "@fp/ui/craft";
import type { PageGuide } from "@fp/ui/craft";
import { helpContent } from "./helpContent";

const REGION_IDS = [
  "home-hero",
  "ready-for-field",
  "records-table",
  "lane-chip",
  "trait-fit",
  "plate",
  "capture-frame-check",
  "sensitive-lane",
  "circle-validations",
  "lanes-hero",
  "operator-spend",
  "flora-browser",
  "map-pins",
];

afterEach(() => {
  document.body.innerHTML = "";
});

function show(node: React.ReactElement): { host: HTMLElement; unmount: () => void } {
  const host = document.createElement("div");
  document.body.append(host);
  const root: Root = createRoot(host);
  act(() => {
    root.render(node);
  });
  return {
    host,
    unmount: () => {
      act(() => {
        root.unmount();
      });
    },
  };
}

describe("herbarium help", () => {
  it("every result region has a help entry", () => {
    for (const regionId of REGION_IDS) {
      expect(helpContent.regions[regionId], regionId).not.toBeUndefined();
    }
  });

  it("every help entry has an aria-label subject", () => {
    for (const regionId of REGION_IDS) {
      const doc = helpContent.regions[regionId];
      const { host, unmount } = show(<HelpButton regionId={regionId} doc={doc} />);
      const button = host.querySelector(`button[data-help="${regionId}"]`);
      expect(button, regionId).not.toBeNull();
      expect(button?.getAttribute("aria-label")).toBe(doc.subject);
      unmount();
    }
  });

  it("a page's How it works opens its own guide beside the title", async () => {
    const guide: PageGuide = {
      path: "/dashboard/records",
      page: "Records",
      lead: "The records of this day-log.",
      overview: ["Every specimen of this day-log with its evidence, lane and state."],
      sections: [
        {
          id: "records-table",
          title: "Records table",
          body: "How many target species of your outing sheet you have confirmed today.",
          items: [{ term: "Evidence", text: "Traits that agree with the key." }],
        },
      ],
      useCase: {
        title: "Confirm a record",
        goal: "Confirm one record of the day-log.",
        steps: [{ do: "Open the day-log.", expect: "The rows are listed." }],
        done: "The row shows Confirmed.",
      },
    };
    const host = document.createElement("div");
    document.body.append(host);
    const root: Root = createRoot(host);
    act(() => {
      root.render(
        <>
          <main>
            <h1>Records</h1>
          </main>
          <PageGuideHost
            pathname="/dashboard/records"
            guideFor={() => guide}
            regions={helpContent.regions}
            placementOf={() => "top"}
          />
        </>,
      );
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    const heading = host.querySelector("main h1");
    const slot = heading?.nextElementSibling;
    const button = slot?.querySelector("button.pg-open") as HTMLElement | null;
    expect(button?.textContent).toBe("How it works");
    await act(async () => {
      button?.click();
    });
    expect(document.body.textContent ?? "").toContain("How Records works");
    act(() => {
      root.unmount();
    });
  });

  it("every help doc is within the limits of the help spec", () => {
    const problems: string[] = [];
    for (const regionId of REGION_IDS) {
      for (const problem of checkHelpDoc(helpContent.regions[regionId])) {
        problems.push(`${regionId}: ${problem}`);
      }
    }
    expect(problems).toEqual([]);
  });
});
