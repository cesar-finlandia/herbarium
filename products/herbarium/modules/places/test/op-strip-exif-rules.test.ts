import { describe, expect, it } from "vitest";
import { stripExifRules } from "../src/op-strip-exif-rules.js";
import { moduleContext } from "./support/context.js";

const TWELVE = [
  "GPSLatitude",
  "GPSLongitude",
  "GPSAltitude",
  "GPSImgDirection",
  "DateTimeOriginal",
  "Make",
  "Model",
  "Software",
  "SerialNumber",
  "MakerNote",
  "ThumbnailImage",
  "OwnerName",
];

describe("stripExifRules", () => {
  it("a captured photograph lists the twelve fields and strips the location", async () => {
    const result = await stripExifRules(moduleContext("places"), {
      photoRef: "photo-1",
    });
    expect(result).toEqual({
      status: "ok",
      value: { location: "stripped", fields: TWELVE },
    });
  });

  it("an imported photograph also lists ImageUniqueID", async () => {
    const result = await stripExifRules(moduleContext("places"), {
      photoRef: "import:photo-1",
    });
    expect(result).toEqual({
      status: "ok",
      value: { location: "stripped", fields: [...TWELVE, "ImageUniqueID"] },
    });
  });

  it("the location is stripped in both cases", async () => {
    for (const photoRef of ["photo-1", "import:photo-1"]) {
      const result = await stripExifRules(moduleContext("places"), { photoRef });
      if (result.status === "error") throw new Error("expected ok");
      expect(result.value.location).toBe("stripped");
    }
  });
});
