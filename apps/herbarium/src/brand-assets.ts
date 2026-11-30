// Brand asset map: reads public/brand the way another app of the platform does and
// exposes each parsable file as an AssetRef for the landing RenderCtx.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { AssetRef } from "@fp/sections";

function svgDims(text: string): { width: number; height: number } | null {
  const viewBox = /viewBox="[\d.\-+]+\s+[\d.\-+]+\s+([\d.]+)\s+([\d.]+)"/.exec(text);
  if (viewBox !== null) {
    return { width: Math.round(Number(viewBox[1])), height: Math.round(Number(viewBox[2])) };
  }
  return null;
}

// The Studio writes generated slots as .webp (hero, screen-*) and .png
// rasters, which svgDims skips, so the landing images would render without
// dimensions. Minimal header parsers (no new dependency) cover exactly the
// formats the apply writes.
function pngDims(bytes: Buffer): { width: number; height: number } | null {
  if (bytes.length < 24) return null;
  if (bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4e || bytes[3] !== 0x47) return null;
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

function webpDims(bytes: Buffer): { width: number; height: number } | null {
  if (bytes.length < 30) return null;
  if (bytes.toString("ascii", 0, 4) !== "RIFF" || bytes.toString("ascii", 8, 12) !== "WEBP") return null;
  const chunk = bytes.toString("ascii", 12, 16);
  if (chunk === "VP8X") {
    if (bytes.length < 30) return null;
    const w = ((bytes[24] as number) | ((bytes[25] as number) << 8) | ((bytes[26] as number) << 16)) + 1;
    const h = ((bytes[27] as number) | ((bytes[28] as number) << 8) | ((bytes[29] as number) << 16)) + 1;
    return { width: w, height: h };
  }
  if (chunk === "VP8 ") {
    if (bytes.length < 30) return null;
    return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff };
  }
  if (chunk === "VP8L") {
    if (bytes.length < 25) return null;
    const b0 = bytes[21] as number;
    const b1 = bytes[22] as number;
    const b2 = bytes[23] as number;
    const b3 = bytes[24] as number;
    const w = (b0 | ((b1 & 0x3f) << 8)) + 1;
    const h = (((b1 >> 6) | (b2 << 2) | ((b3 & 0x0f) << 10))) + 1;
    return { width: w, height: h };
  }
  return null;
}

/** All parsable files under public/brand, keyed by basename. */
export function brandAssets(): Record<string, AssetRef> {
  const dir = path.join(process.cwd(), "public", "brand");
  let files: string[];
  try {
    files = readdirSync(dir);
  } catch {
    return {};
  }
  const out: Record<string, AssetRef> = {};
  for (const file of files) {
    const ext = path.extname(file).toLowerCase();
    const key = path.basename(file, path.extname(file));
    try {
      if (ext === ".svg") {
        const dims = svgDims(readFileSync(path.join(dir, file), "utf8"));
        if (dims === null) continue;
        out[key] = { src: `/brand/${file}`, width: dims.width, height: dims.height, alt: key };
      } else if (ext === ".png" || ext === ".webp") {
        const dims = ext === ".png" ? pngDims(readFileSync(path.join(dir, file))) : webpDims(readFileSync(path.join(dir, file)));
        if (dims === null || dims.width <= 0 || dims.height <= 0) continue;
        out[key] = { src: `/brand/${file}`, width: dims.width, height: dims.height, alt: key };
      }
    } catch {
      continue;
    }
  }
  return out;
}
