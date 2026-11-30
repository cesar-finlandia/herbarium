// @vitest-environment jsdom
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
// One test per result region (DP-UI WU-UI-07): the region has a source entry and shows the
// value its source returns for an operation result. Rendered with react-dom (no new dependency).
import { describe, expect, it } from "vitest";
import { REGION_SOURCES, valueOf } from "./regions";

describe("herbarium region data", () => {
  it("region home-hero shows the value its source returns", () => {
    expect(REGION_SOURCES["home-hero"]).not.toBeUndefined();
    expect(valueOf("home-hero", { confirmed: 3, total: 10 })).toEqual([3, 10]);
  });

  it("region ready-for-field shows the value its source returns", () => {
    expect(REGION_SOURCES["ready-for-field"]).not.toBeUndefined();
    const payload = { model: { downloaded: true }, packs: ["alps"], appCached: true, pending: 0 };
    expect(valueOf("ready-for-field", payload)).toEqual([{ downloaded: true }, ["alps"], true, 0]);
  });

  it("region records-table shows the value its source returns", () => {
    expect(REGION_SOURCES["records-table"]).not.toBeUndefined();
    const payload = { records: [{ id: "r1" }, { id: "r2" }] };
    expect(valueOf("records-table", payload)).toEqual([{ id: "r1" }, { id: "r2" }]);
  });

  it("region lane-chip shows the value its source returns", () => {
    expect(REGION_SOURCES["lane-chip"]).not.toBeUndefined();
    expect(valueOf("lane-chip", { lane: "device" })).toBe("device");
  });

  it("region trait-fit shows the value its source returns", () => {
    expect(REGION_SOURCES["trait-fit"]).not.toBeUndefined();
    expect(valueOf("trait-fit", { fit: { agreed: 7, total: 8 } })).toEqual([7, 8]);
  });

  it("region plate shows the value its source returns", () => {
    expect(REGION_SOURCES["plate"]).not.toBeUndefined();
    const comparison = { left: "Quercus", right: "Fagus" };
    expect(valueOf("plate", { comparison })).toEqual(comparison);
  });

  it("region capture-frame-check shows the value its source returns", () => {
    expect(REGION_SOURCES["capture-frame-check"]).not.toBeUndefined();
    const frames = [{ blur: 0.1 }];
    expect(valueOf("capture-frame-check", { frames })).toEqual(frames);
  });

  it("region sensitive-lane shows the value its source returns", () => {
    expect(REGION_SOURCES["sensitive-lane"]).not.toBeUndefined();
    expect(valueOf("sensitive-lane", { detail: { sensitive: true } })).toBe(true);
  });

  it("region circle-validations shows the value its source returns", () => {
    expect(REGION_SOURCES["circle-validations"]).not.toBeUndefined();
    const payload = { invites: [{ id: "i1" }], validations: [{ id: "v1" }] };
    expect(valueOf("circle-validations", payload)).toEqual([[{ id: "i1" }], [{ id: "v1" }]]);
  });

  it("region lanes-hero shows the value its source returns", () => {
    expect(REGION_SOURCES["lanes-hero"]).not.toBeUndefined();
    const payload = { lanes: { deviceShare: 0.9 }, cloudCalls: [{ id: "c1" }] };
    expect(valueOf("lanes-hero", payload)).toEqual([0.9, [{ id: "c1" }]]);
  });

  it("region operator-spend shows the value its source returns", () => {
    expect(REGION_SOURCES["operator-spend"]).not.toBeUndefined();
    expect(valueOf("operator-spend", { cap: { paused: false, spentToday: 12.5 } })).toEqual([false, 12.5]);
  });

  it("region flora-browser shows the value its source returns", () => {
    expect(REGION_SOURCES["flora-browser"]).not.toBeUndefined();
    const taxa = [{ name: "Quercus robur" }];
    expect(valueOf("flora-browser", { taxa })).toEqual(taxa);
  });

  it("region map-pins shows the value its source returns", () => {
    expect(REGION_SOURCES["map-pins"]).not.toBeUndefined();
    const records = [{ id: "r1" }];
    expect(valueOf("map-pins", { records, offline: false })).toEqual([records, false]);
  });
});
