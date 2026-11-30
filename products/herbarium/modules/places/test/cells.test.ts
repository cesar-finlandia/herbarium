import { describe, expect, it } from "vitest";
import { cellOf, parseCell, wideStep } from "../src/cells.js";

describe("cells", () => {
  it("a point gives the documented cell text", () => {
    expect(cellOf(4500000, 2300000, 1000)).toBe("g1000:4500:2300");
  });

  it("parseCell round-trips a cell and refuses other text", () => {
    expect(parseCell(cellOf(4500000, 2300000, 1000))).toEqual({
      step: 1000,
      i: 4500,
      j: 2300,
    });
    expect(parseCell("label")).toBeNull();
    expect(parseCell("g1000:4500")).toBeNull();
  });

  it("wideStep defaults to 10 km (9009) and honours the configuration", () => {
    expect(wideStep({})).toBe(9009);
    expect(wideStep({ coarse_cell_km: 20 })).toBe(18018);
  });

  it("wideStep is never below 1000", () => {
    expect(wideStep({ coarse_cell_km: 1 })).toBe(1000);
    expect(wideStep({ coarse_cell_km: 0.5 })).toBe(9009);
  });
});
