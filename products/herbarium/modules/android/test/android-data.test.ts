import { describe, expect, it } from "vitest";
import { declaration } from "../src/declaration.js";
import { LISTING } from "../src/listing.js";

describe("android-data", () => {
  it("the declaration has the five capabilities with use cases and scenarios", () => {
    const decl = declaration();
    expect(decl.capabilities.map((c) => c.id)).toEqual([
      "camera",
      "offline-sync",
      "deep-link",
      "share-out",
      "hybrid-inference",
    ]);
    for (const cap of decl.capabilities) {
      expect(cap.useCases.length).toBeGreaterThan(0);
      expect(cap.scenarios.length).toBeGreaterThan(0);
    }
  });

  it("the permissions are exactly the sorted list the capabilities need", () => {
    const decl = declaration();
    expect(decl.permissions).toEqual([
      "android.permission.ACCESS_NETWORK_STATE",
      "android.permission.CAMERA",
      "android.permission.INTERNET",
    ]);
    expect([...decl.permissions].sort()).toEqual(decl.permissions);
  });

  it("the camera permission has a rationale", () => {
    const decl = declaration();
    expect(decl.rationales["android.permission.CAMERA"]).toBe(
      "The camera photographs the specimen you want to identify.",
    );
  });

  it("the web urls and the host agree", () => {
    const decl = declaration();
    expect(decl.hosts).toEqual(["herbarium.example.org"]);
    expect(decl.webUrl.release).toBe("https://herbarium.example.org");
    expect(decl.webUrl.debug).toBe("http://10.0.2.2:4114");
  });

  it("the short description is at most 80 characters and the full description at most 4000", () => {
    expect(LISTING.shortDescription.length).toBeLessThanOrEqual(80);
    expect(LISTING.fullDescription.length).toBeLessThanOrEqual(4000);
  });

  it(
    "the listing has six screenshots on real routes with headlines of at most 60 characters",
    () => {
      expect(LISTING.screenshots).toHaveLength(6);
      for (const shot of LISTING.screenshots) {
        expect(shot.route.startsWith("/")).toBe(true);
        expect(shot.headline.length).toBeLessThanOrEqual(60);
        expect(shot.theme).toBe("dark");
      }
    },
  );
});
