// @vitest-environment jsdom
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
// A plant card shows its stored text without a connection, and its photograph frame says the image will download later.
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import type { CatalogEntry } from "./web-catalog.js";
import { SpeciesDetails } from "./web-species-details.js";

const ENTRY: CatalogEntry = {
  gbifKey: 1,
  scientificName: "Picea abies",
  authority: "(L.) H.Karst.",
  family: "Pinaceae",
  genus: "Picea",
  commonNames: { fi: ["kuusi"], sv: [], en: ["Norway spruce"] },
  description: { summary: "A large evergreen conifer.", sections: {} },
  source: { name: "Wikipedia", url: "https://en.wikipedia.org/wiki/Picea_abies", finnishUrl: null, licence: "CC BY-SA 4.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0/", retrieved: "2026-11-30" },
  rules: [],
  facts: {},
  photos: [
    { url: "https://commons.wikimedia.org/wiki/Special:FilePath/x.jpg?width=640", organ: "whole_plant", credit: "A, CC BY", artist: "A", licence: "CC BY", licenceUrl: "https://creativecommons.org/licenses/by/4.0/", sourcePage: "https://commons.wikimedia.org/wiki/File:x.jpg" },
  ],
  moreInfo: [{ label: "Wikipedia", url: "https://en.wikipedia.org/wiki/Picea_abies" }],
};

afterEach(() => {
  document.body.innerHTML = "";
});

async function show(online: boolean): Promise<HTMLElement> {
  Object.defineProperty(navigator, "onLine", { value: online, configurable: true });
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createRoot(host).render(<SpeciesDetails entry={ENTRY} />);
  });
  return host;
}

describe("plant card without a connection", () => {
  it("shows the stored text and a note in place of the image", async () => {
    const host = await show(false);
    expect(host.textContent).toContain("A large evergreen conifer.");
    expect(host.textContent).toContain("Image will download when an internet connection is available.");
    expect(host.querySelector("img")).toBeNull();
    expect(host.querySelector('a[href="https://commons.wikimedia.org/wiki/File:x.jpg"]')).not.toBeNull();
  });

  it("asks the browser for the image from its address when online", async () => {
    const host = await show(true);
    expect(host.querySelector("img")?.getAttribute("src")).toBe(ENTRY.photos[0]?.url);
    expect(host.textContent).not.toContain("Image will download");
  });
});
