import type { ModuleContext } from "@fp/contract";
import { ok } from "@fp/kernel";
import type { Result } from "@fp/kernel";
import type { In, Out } from "./types.js";

const FIELDS = [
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

export async function stripExifRules(
  ctx: ModuleContext,
  input: In<"strip_exif_rules">,
): Promise<Result<Out<"strip_exif_rules">>> {
  void ctx;
  const fields = input.photoRef.startsWith("import:")
    ? [...FIELDS, "ImageUniqueID"]
    : [...FIELDS];
  return ok({ location: "stripped", fields });
}
