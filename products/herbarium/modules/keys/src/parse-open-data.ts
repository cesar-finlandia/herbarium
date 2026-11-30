import type { ParsedKey } from "./parse-key-table.js";
import {
  normalizePhotoList,
  normalizeTaxaList,
  type OpenDataBatch,
} from "./parse-open-data-steps.js";

export function parseOpenData(text: string): ParsedKey {
  const empty: ParsedKey = { taxa: [], rules: [], photos: [], problems: [] };
  let data: unknown;
  try {
    data = JSON.parse(text) as unknown;
  } catch {
    return { ...empty, problems: ["open data: not valid JSON"] };
  }
  if (typeof data !== "object" || data === null) {
    return { ...empty, problems: ["open data: neither taxa nor photos"] };
  }
  const record = data as Record<string, unknown>;
  const taxaRaw = Array.isArray(record["taxa"]) ? (record["taxa"] as unknown[]) : undefined;
  const photosRaw = Array.isArray(record["photos"]) ? (record["photos"] as unknown[]) : undefined;
  if (taxaRaw === undefined && photosRaw === undefined) {
    return { ...empty, problems: ["open data: neither taxa nor photos"] };
  }
  const batch: OpenDataBatch = {
    taxa: [],
    photos: [],
    problems: [],
    seenFamily: new Set<string>(),
    seenGenus: new Set<string>(),
  };
  if (taxaRaw !== undefined) normalizeTaxaList(batch, taxaRaw);
  if (photosRaw !== undefined) normalizePhotoList(batch, photosRaw);
  return { taxa: batch.taxa, rules: [], photos: batch.photos, problems: batch.problems };
}
