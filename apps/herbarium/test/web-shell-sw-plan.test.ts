// Run from the repository root:
// pnpm product verify vitest apps/herbarium/test/web-shell-sw-plan.test.ts --expect 5
import { describe, expect, it } from "vitest";
import {
  buildAssetPaths,
  fallbackDocument,
  manifestJson,
  precacheList,
  SPECIES_FALLBACK_DOCUMENT,
  SHELL_CACHE,
} from "../src/web-shell-sw-plan.js";

describe("herbarium installable offline shell plan", () => {
  it("the precache list keeps assets and routes only", () => {
    expect(precacheList(["/app.js", "/font.woff2", "/photo.png", "/data.json"])).toEqual([
      "/app.js",
      "/dashboard",
      "/dashboard/finds",
      "/dashboard/flora",
      "/dashboard/settings",
      "/font.woff2",
    ]);
  });

  it("the list is sorted without duplicates", () => {
    expect(precacheList(["/b.css", "/a.css", "/b.css", "/dashboard"])).toEqual([
      "/a.css",
      "/b.css",
      "/dashboard",
      "/dashboard/finds",
      "/dashboard/flora",
      "/dashboard/settings",
    ]);
    expect(SHELL_CACHE).toBe("herbarium-shell-v1");
  });

  it("the manifest names the app, the start URL and standalone display", () => {
    const manifest = JSON.parse(manifestJson()) as {
      name: string;
      start_url: string;
      display: string;
    };
    expect(manifest.name).toBe("Herbarium");
    expect(manifest.start_url).toBe("/dashboard");
    expect(manifest.display).toBe("standalone");
  });
});

describe("herbarium plant card offline fallback (F-43-47)", () => {
  it("plant cards fall back to the cached Flora shell only", () => {
    expect(fallbackDocument("/dashboard/flora/123")).toBe(SPECIES_FALLBACK_DOCUMENT);
    expect(fallbackDocument("/dashboard/flora")).toBeNull();
    expect(fallbackDocument("/dashboard/finds")).toBeNull();
    expect(fallbackDocument("/login")).toBeNull();
  });

  it("the worker precaches served build assets only", () => {
    expect(buildAssetPaths(["_next/static/chunks/app.js", "_next/static/css/main.css", "_next/image?url=x", "public/brand/mark.svg"])).toEqual([
      "/_next/static/chunks/app.js",
      "/_next/static/css/main.css",
    ]);
  });
});
