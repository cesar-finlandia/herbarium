import { describe, expect, it } from "vitest";
import { LISTING } from "../src/listing.js";

describe("listing", () => {
  it("the six screenshots keep their order", () => {
    expect(LISTING.screenshots.map((s) => s.route)).toEqual([
      "/dashboard/capture",
      "/dashboard/records",
      "/dashboard/records",
      "/dashboard/records",
      "/dashboard/flora",
      "/dashboard/map",
    ]);
  });

  it("the texts are the literal texts of the plan", () => {
    expect(LISTING.appName).toBe("Herbarium");
    expect(LISTING.shortDescription).toBe(
      "Identify plants offline. Every name comes with its evidence.",
    );
    expect(LISTING.fullDescription).toBe(
      "Herbarium is a field botany notebook. Photograph a leaf, a flower or a fruit " +
        "and the app reads its traits on your phone, even with no signal, then checks " +
        "them against the published key you chose. It admits a name only when the traits " +
        "support it, at the lowest rank the evidence allows, and shows how many of the " +
        "key's traits agree. When two species look alike it shows a comparison plate " +
        "with the one trait that separates them and the key section that says so. Mark " +
        "a rare plant as sensitive and it never leaves your device. Records, key packs " +
        "and the map work offline and sync when you are back in range. Invite your society " +
        "to an outing, share cards with the licence of every photograph, and export " +
        "your day-log in Darwin Core.",
    );
    expect(LISTING.category).toBe("Education");
    expect(LISTING.contentRating).toBe("Everyone");
    expect(LISTING.privacyUrlPath).toBe("/privacy");
    expect(LISTING.deletionUrlPath).toBe("/account-deletion");
  });
});
