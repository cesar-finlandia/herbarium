import { isErr, ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { unavailable } from "./common.js";
import type { In } from "./types.js";

type PhotoInput = In<"publish_record">["photos"][number];
type PhotoCredit = { licence: string; attribution: string };
type StoredPhoto = {
  artifactId: string;
  organ: PhotoInput["organ"];
  width: number;
  height: number;
  licence: string;
  attribution: string;
};
type SharedPhotoValue = {
  image: { organ: PhotoInput["organ"]; size: { width: number; height: number }; data: string };
  credit: PhotoCredit;
};

function storedPhotos(photosJson: string): StoredPhoto[] {
  try {
    const parsed: unknown = JSON.parse(photosJson);
    if (Array.isArray(parsed)) return parsed as StoredPhoto[];
  } catch {
    return [];
  }
  return [];
}

function encodeBytes(bytes: Uint8Array): string {
  let text = "";
  for (let at = 0; at < bytes.length; at += 8192) {
    text += String.fromCharCode(...bytes.subarray(at, at + 8192));
  }
  return btoa(text);
}

export function decodePhoto(data: string): Uint8Array | null {
  let text: string;
  try {
    text = atob(data);
  } catch {
    return null;
  }
  if (text.length === 0 || text.length > 409600) return null;
  const bytes = new Uint8Array(text.length);
  for (let index = 0; index < text.length; index += 1) {
    bytes[index] = text.charCodeAt(index) & 0xff;
  }
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return null;
  return bytes;
}

export async function storePhotos(
  ctx: ModuleContext,
  prefix: string,
  photos: PhotoInput[],
  credit: PhotoCredit,
): Promise<Result<StoredPhoto[]>> {
  const stored: StoredPhoto[] = [];
  for (let index = 0; index < photos.length; index += 1) {
    const photo = photos[index] as PhotoInput;
    const bytes = decodePhoto(photo.data);
    if (bytes === null) return unavailable("photo does not decode");
    const put = await ctx.files.put(prefix + "/" + String(index) + ".jpg", bytes, {
      contentType: "image/jpeg",
      retentionClass: "until_deletion",
    });
    if (isErr(put)) return unavailable(put.error.operatorDetail);
    stored.push({
      artifactId: String(put.value.artifactId),
      organ: photo.organ,
      width: photo.size.width,
      height: photo.size.height,
      licence: credit.licence,
      attribution: credit.attribution,
    });
  }
  return ok(stored);
}

export async function dropPhotos(
  ctx: ModuleContext,
  photosJson: string,
): Promise<Result<void>> {
  const stored = storedPhotos(photosJson);
  if (stored.length === 0) return ok(undefined);
  if (ctx.files.remove === undefined) return unavailable("no remove");
  for (const photo of stored) {
    const removed = await ctx.files.remove(photo.artifactId as never);
    if (isErr(removed)) {
      if (removed.error.class === "not_found") continue;
      return unavailable(removed.error.operatorDetail);
    }
  }
  return ok(undefined);
}

export async function loadPhotos(
  ctx: ModuleContext,
  photosJson: string,
): Promise<Result<SharedPhotoValue[]>> {
  const stored = storedPhotos(photosJson);
  const values: SharedPhotoValue[] = [];
  for (const photo of stored) {
    const bytes = await ctx.files.get(photo.artifactId as never);
    if (isErr(bytes)) return unavailable(bytes.error.operatorDetail);
    values.push({
      image: {
        organ: photo.organ,
        size: { width: photo.width, height: photo.height },
        data: encodeBytes(bytes.value),
      },
      credit: { licence: photo.licence, attribution: photo.attribution },
    });
  }
  return ok(values);
}
