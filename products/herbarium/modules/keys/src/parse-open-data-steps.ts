import type { ParsedKey } from "./parse-key-table.js";

export type OpenDataBatch = {
  taxa: ParsedKey["taxa"];
  photos: ParsedKey["photos"];
  problems: string[];
  seenFamily: Set<string>;
  seenGenus: Set<string>;
};

export function textOf(entry: Record<string, unknown>, field: string): string {
  const value = entry[field];
  return typeof value === "string" ? value : "";
}

export function ensureBatchFamily(batch: OpenDataBatch, family: string): void {
  if (batch.seenFamily.has(family)) return;
  batch.seenFamily.add(family);
  batch.taxa.push({
    ref: `f:${family}`,
    rank: "family",
    name: family,
    authority: "",
    commonName: "",
    family,
    parentRef: "",
    nativity: "",
    nativityRegion: "",
    status: "",
    statusSource: "",
  });
}

export function ensureBatchGenus(batch: OpenDataBatch, genus: string, family: string): void {
  if (batch.seenGenus.has(genus)) return;
  batch.seenGenus.add(genus);
  batch.taxa.push({
    ref: `g:${genus}`,
    rank: "genus",
    name: genus,
    authority: "",
    commonName: "",
    family,
    parentRef: `f:${family}`,
    nativity: "",
    nativityRegion: "",
    status: "",
    statusSource: "",
  });
}

export function pushBatchSpecies(batch: OpenDataBatch, entry: Record<string, unknown>): void {
  const species = textOf(entry, "species");
  const genus = textOf(entry, "genus");
  const family = textOf(entry, "family");
  batch.taxa.push({
    ref: `s:${species}`,
    rank: "species",
    name: species,
    authority: textOf(entry, "authority"),
    commonName: textOf(entry, "common"),
    family,
    parentRef: `g:${genus}`,
    nativity: textOf(entry, "nativity"),
    nativityRegion: textOf(entry, "region"),
    status: textOf(entry, "status"),
    statusSource: textOf(entry, "source"),
  });
}

export function normalizeTaxaItem(batch: OpenDataBatch, item: unknown, n: number): void {
  if (typeof item !== "object" || item === null) {
    batch.problems.push(`taxa[${n}]: needs family, genus and species`);
    return;
  }
  const entry = item as Record<string, unknown>;
  const family = textOf(entry, "family");
  const genus = textOf(entry, "genus");
  const species = textOf(entry, "species");
  if (family === "" || genus === "" || species === "") {
    batch.problems.push(`taxa[${n}]: needs family, genus and species`);
    return;
  }
  if (species !== genus && !species.startsWith(`${genus} `)) {
    batch.problems.push(`taxa[${n}]: species does not belong to the genus`);
    return;
  }
  ensureBatchFamily(batch, family);
  ensureBatchGenus(batch, genus, family);
  pushBatchSpecies(batch, entry);
}

export function normalizeTaxaList(batch: OpenDataBatch, taxaRaw: unknown[]): void {
  if (taxaRaw.length > 200) {
    batch.problems.push("open data: only the first 200 entries were read");
  }
  taxaRaw.slice(0, 200).forEach((item, n) => {
    normalizeTaxaItem(batch, item, n);
  });
}

export function isValidDimension(value: unknown): boolean {
  return typeof value === "number" && Number.isInteger(value) && value >= 1;
}

export function isValidBytes(value: unknown): boolean {
  if (value === undefined) return true;
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

export function photoSizeProblem(entry: Record<string, unknown>): string | undefined {
  if (!isValidDimension(entry["width"])) return "width";
  if (!isValidDimension(entry["height"])) return "height";
  if (!isValidBytes(entry["bytes"])) return "bytes";
  return undefined;
}

export function photoProblem(entry: Record<string, unknown>): string | undefined {
  if (textOf(entry, "taxon") === "") return "taxon";
  if (!textOf(entry, "url").startsWith("https://")) return "url";
  const size = photoSizeProblem(entry);
  if (size !== undefined) return size;
  if (textOf(entry, "credit") === "") return "credit";
  if (textOf(entry, "licence") === "") return "licence";
  return undefined;
}

export function normalizePhotoItem(batch: OpenDataBatch, item: unknown, n: number): void {
  const clean = typeof item === "object" && item !== null ? item : {};
  const entry = clean as Record<string, unknown>;
  const bad = photoProblem(entry);
  if (bad !== undefined) {
    batch.problems.push(`photos[${n}]: ${bad} is not valid`);
    return;
  }
  const bytes = entry["bytes"];
  const size = typeof bytes === "number" ? bytes : 60000;
  batch.photos.push({
    taxon: textOf(entry, "taxon"),
    url: textOf(entry, "url"),
    width: entry["width"] as number,
    height: entry["height"] as number,
    bytes: size,
    credit: textOf(entry, "credit"),
    licence: textOf(entry, "licence"),
  });
}

export function normalizePhotoList(batch: OpenDataBatch, photosRaw: unknown[]): void {
  if (photosRaw.length > 200) {
    batch.problems.push("open data: only the first 200 entries were read");
  }
  photosRaw.slice(0, 200).forEach((item, n) => {
    normalizePhotoItem(batch, item, n);
  });
}
