// @vitest-environment jsdom
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
// One render test per state listed in DP-UI §3.6 for each of the four own components
// (Lane chip, Trait-fit meter, Photo collage, Bottom bar): 4 × 9 = 36.
// Rendered with react-dom (no new test dependency).
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { BottomBar } from "./BottomBar";
import { LaneChip } from "./LaneChip";
import { PhotoCollage } from "./PhotoCollage";
import { TraitFit } from "./TraitFit";

afterEach(() => {
  document.body.innerHTML = "";
});

function show(node: React.ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  act(() => {
    createRoot(host).render(node);
  });
  return host;
}

const PHOTOS = [
  { src: "/leaf.jpg", alt: "Leaf photograph", organ: "Leaf" },
  { src: "/flower.jpg", alt: "Flower photograph", organ: "Flower" },
  { src: "/bark.jpg", alt: "Bark photograph", organ: "Bark" },
  { src: "/fruit.jpg", alt: "Fruit photograph", organ: "Fruit" },
];

describe("LaneChip", () => {
  it("LaneChip renders its default state", () => {
    const host = show(<LaneChip lane="device" />);
    expect(host.querySelector('[data-lane="device"]')).not.toBeNull();
    expect(host.textContent ?? "").toContain("On device");
  });
  it("LaneChip renders its hover state", () => {
    const host = show(<LaneChip lane="cloud" state="hover" />);
    expect(host.querySelector('[data-state="hover"]')).not.toBeNull();
    expect(host.textContent ?? "").toContain("In cloud");
  });
  it("LaneChip renders its focus-visible state", () => {
    const host = show(<LaneChip lane="device" state="focus-visible" />);
    const chip = host.querySelector('[data-state="focus-visible"]');
    expect(chip).not.toBeNull();
    expect(chip?.getAttribute("tabindex")).toBe("0");
  });
  it("LaneChip renders its active state", () => {
    const host = show(<LaneChip lane="device" state="active" />);
    expect(host.querySelector('[data-state="active"]')).not.toBeNull();
  });
  it("LaneChip renders its disabled state", () => {
    const host = show(<LaneChip lane="device" state="disabled" />);
    expect(host.querySelector('[aria-disabled="true"]')).not.toBeNull();
  });
  it("LaneChip renders its loading state", () => {
    const host = show(<LaneChip lane="device" state="loading" />);
    expect(host.querySelector('[aria-busy="true"]')).not.toBeNull();
  });
  it("LaneChip renders its empty state", () => {
    const host = show(<LaneChip lane="device" state="empty" />);
    expect(host.textContent ?? "").toContain("No reading");
  });
  it("LaneChip renders its error state", () => {
    const host = show(<LaneChip lane="device" state="error" />);
    expect(host.querySelector('[data-tone="danger"]')).not.toBeNull();
    expect(host.textContent ?? "").toContain("Lane unknown");
  });
  it("LaneChip renders its degraded state", () => {
    const host = show(<LaneChip lane="cloud" state="degraded" />);
    expect(host.querySelector('[data-tone="degraded"]')).not.toBeNull();
    expect(host.textContent ?? "").toContain("In cloud");
  });
});

describe("TraitFit", () => {
  it("TraitFit renders its default state", () => {
    const host = show(<TraitFit agreed={7} total={8} unseen={["Stipules"]} />);
    expect(host.textContent ?? "").toContain("7 of 8 traits agree");
    expect(host.textContent ?? "").toContain("not seen: Stipules");
  });
  it("TraitFit renders its hover state", () => {
    const host = show(<TraitFit agreed={7} total={8} unseen={[]} state="hover" />);
    expect(host.querySelector('[data-state="hover"]')).not.toBeNull();
  });
  it("TraitFit renders its focus-visible state", () => {
    const host = show(<TraitFit agreed={7} total={8} unseen={[]} state="focus-visible" />);
    const meter = host.querySelector('[data-state="focus-visible"]');
    expect(meter).not.toBeNull();
    expect(meter?.getAttribute("tabindex")).toBe("0");
  });
  it("TraitFit renders its active state", () => {
    const host = show(<TraitFit agreed={7} total={8} unseen={[]} state="active" />);
    expect(host.querySelector('[data-state="active"]')).not.toBeNull();
  });
  it("TraitFit renders its disabled state", () => {
    const host = show(<TraitFit agreed={7} total={8} unseen={[]} state="disabled" />);
    expect(host.querySelector('[aria-disabled="true"]')).not.toBeNull();
  });
  it("TraitFit renders its loading state", () => {
    const host = show(<TraitFit agreed={7} total={8} unseen={[]} state="loading" />);
    expect(host.querySelector('[aria-busy="true"]')).not.toBeNull();
  });
  it("TraitFit renders its empty state", () => {
    const host = show(<TraitFit agreed={0} total={0} unseen={[]} state="empty" />);
    expect(host.textContent ?? "").toContain("No traits yet");
  });
  it("TraitFit renders its error state", () => {
    const host = show(<TraitFit agreed={7} total={8} unseen={[]} state="error" />);
    expect(host.querySelector('[data-tone="danger"]')).not.toBeNull();
    expect(host.textContent ?? "").toContain("Traits unavailable");
  });
  it("TraitFit renders its degraded state", () => {
    const host = show(<TraitFit agreed={7} total={8} unseen={["Stipules"]} state="degraded" />);
    expect(host.querySelector('[data-tone="degraded"]')).not.toBeNull();
    expect(host.textContent ?? "").toContain("7 of 8 traits agree");
  });
});

describe("PhotoCollage", () => {
  it("PhotoCollage renders its default state", () => {
    const host = show(<PhotoCollage photos={PHOTOS} />);
    expect(host.querySelector('img[alt="Leaf photograph"]')).not.toBeNull();
    expect(host.textContent ?? "").toContain("+1 more");
  });
  it("PhotoCollage renders its hover state", () => {
    const host = show(<PhotoCollage photos={PHOTOS.slice(0, 2)} state="hover" />);
    expect(host.querySelector('[data-state="hover"]')).not.toBeNull();
  });
  it("PhotoCollage renders its focus-visible state", () => {
    const host = show(<PhotoCollage photos={PHOTOS.slice(0, 1)} state="focus-visible" />);
    const collage = host.querySelector('[data-state="focus-visible"]');
    expect(collage).not.toBeNull();
    expect(collage?.getAttribute("tabindex")).toBe("0");
  });
  it("PhotoCollage renders its active state", () => {
    const host = show(<PhotoCollage photos={PHOTOS.slice(0, 1)} state="active" />);
    expect(host.querySelector('[data-state="active"]')).not.toBeNull();
  });
  it("PhotoCollage renders its disabled state", () => {
    const host = show(<PhotoCollage photos={PHOTOS.slice(0, 1)} state="disabled" />);
    expect(host.querySelector('[aria-disabled="true"]')).not.toBeNull();
  });
  it("PhotoCollage renders its loading state", () => {
    const host = show(<PhotoCollage photos={[]} state="loading" />);
    expect(host.querySelector('[aria-busy="true"]')).not.toBeNull();
  });
  it("PhotoCollage renders its empty state", () => {
    const host = show(<PhotoCollage photos={[]} />);
    expect(host.textContent ?? "").toContain("No photographs yet");
  });
  it("PhotoCollage renders its error state", () => {
    const host = show(<PhotoCollage photos={PHOTOS.slice(0, 1)} state="error" />);
    expect(host.querySelector('[data-tone="danger"]')).not.toBeNull();
    expect(host.textContent ?? "").toContain("Photographs unavailable");
  });
  it("PhotoCollage renders its degraded state", () => {
    const host = show(<PhotoCollage photos={PHOTOS.slice(0, 1)} state="degraded" />);
    expect(host.querySelector('[data-tone="degraded"]')).not.toBeNull();
  });
});

describe("BottomBar", () => {
  it("BottomBar renders its default state", () => {
    const host = show(<BottomBar active="identify" />);
    expect(host.querySelectorAll("nav a")).toHaveLength(4);
    expect(host.querySelector('[aria-current="page"]')).not.toBeNull();
  });
  it("BottomBar renders its hover state", () => {
    const host = show(<BottomBar active="flora" state="hover" />);
    expect(host.querySelector('[data-state="hover"]')).not.toBeNull();
  });
  it("BottomBar renders its focus-visible state", () => {
    const host = show(<BottomBar active="flora" state="focus-visible" />);
    const bar = host.querySelector('[data-state="focus-visible"]');
    expect(bar).not.toBeNull();
    expect(bar?.getAttribute("tabindex")).toBe("0");
  });
  it("BottomBar renders its active state", () => {
    const host = show(<BottomBar active="flora" state="active" />);
    expect(host.querySelector('[data-state="active"]')).not.toBeNull();
  });
  it("BottomBar renders its disabled state", () => {
    const host = show(<BottomBar active="flora" state="disabled" />);
    expect(host.querySelector('[aria-disabled="true"]')).not.toBeNull();
  });
  it("BottomBar renders its loading state", () => {
    const host = show(<BottomBar active="flora" state="loading" />);
    expect(host.querySelector('[aria-busy="true"]')).not.toBeNull();
  });
  it("BottomBar renders its empty state", () => {
    const host = show(<BottomBar active="flora" state="empty" />);
    expect(host.textContent ?? "").toContain("No destinations");
  });
  it("BottomBar renders its error state", () => {
    const host = show(<BottomBar active="flora" state="error" />);
    expect(host.querySelector('[data-tone="danger"]')).not.toBeNull();
  });
  it("BottomBar renders its degraded state", () => {
    const host = show(<BottomBar active="flora" state="degraded" />);
    expect(host.querySelector('[data-tone="degraded"]')).not.toBeNull();
    expect(host.querySelectorAll("nav a")).toHaveLength(4);
  });
});


