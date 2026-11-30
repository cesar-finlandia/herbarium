// Route table of the dashboard: one pure function maps every URL to its page. Run from
// the repository root: pnpm product verify vitest apps/herbarium/test/web-match.test.ts --expect 6
import { describe, expect, it } from "vitest";
import { matchRoute } from "../src/web-match.js";

const PATTERNS = [
  "/dashboard/flora/import",
  "/dashboard/flora/:id",
  "/dashboard/capture",
  "/dashboard/circle/join",
  "/dashboard/circle/shared/:circle/:record",
];

describe("herbarium route table", () => {
  it("an exact path matches its pattern", () => {
    expect(matchRoute("/dashboard/capture", PATTERNS)).toEqual({ pattern: "/dashboard/capture", params: {} });
    expect(matchRoute("/dashboard/circle/join", PATTERNS)).toEqual({
      pattern: "/dashboard/circle/join",
      params: {},
    });
  });

  it("a pattern with :id returns the parameter", () => {
    expect(matchRoute("/dashboard/flora/sage", PATTERNS)).toEqual({
      pattern: "/dashboard/flora/:id",
      params: { id: "sage" },
    });
    expect(matchRoute("/dashboard/circle/shared/circle-1/record-9", PATTERNS)).toEqual({
      pattern: "/dashboard/circle/shared/:circle/:record",
      params: { circle: "circle-1", record: "record-9" },
    });
  });

  it("the import path beats the :id pattern of the same prefix", () => {
    expect(matchRoute("/dashboard/flora/import", PATTERNS)).toEqual({ pattern: "/dashboard/flora/import", params: {} });
  });

  it("a trailing slash is ignored", () => {
    expect(matchRoute("/dashboard/capture/", PATTERNS)).toEqual({ pattern: "/dashboard/capture", params: {} });
  });

  it("a longer path does not match a shorter pattern", () => {
    expect(matchRoute("/dashboard/capture/extra", PATTERNS)).toBeNull();
  });

  it("an unknown path returns null", () => {
    expect(matchRoute("/dashboard/nowhere", PATTERNS)).toBeNull();
  });
});
