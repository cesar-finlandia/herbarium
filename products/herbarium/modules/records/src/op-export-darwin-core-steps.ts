export const DARWIN_COLUMNS = [
  "occurrenceID",
  "basisOfRecord",
  "eventDate",
  "scientificName",
  "taxonRank",
  "family",
  "decimalLatitude",
  "decimalLongitude",
  "coordinateUncertaintyInMeters",
  "identifiedBy",
  "identificationVerificationStatus",
  "associatedMedia",
];

export function darwinCell(cell: string): { lat: string; lon: string; unc: string } | null {
  const parts = /^g(\d+):(\d+):(\d+)$/.exec(cell);
  if (parts === null) return null;
  const size = Number(parts[1]);
  const lat = ((Number(parts[2]) + 0.5) * size) / 100000 - 90;
  const lon = ((Number(parts[3]) + 0.5) * size) / 100000 - 180;
  return { lat: lat.toFixed(6), lon: lon.toFixed(6), unc: String(Math.round(size * 0.8)) };
}

export function darwinRow(
  specimen: Record<string, unknown>,
  day: string,
  coords: { lat: string; lon: string; unc: string },
): string[] {
  return [
    String(specimen["id"]),
    "HumanObservation",
    day.split("T")[0] ?? day,
    String(specimen["name"] ?? ""),
    String(specimen["rank"] ?? ""),
    String(specimen["family"] ?? ""),
    coords.lat,
    coords.lon,
    coords.unc,
    "botanist",
    "verified by the observer",
    String(specimen["photo_count"] ?? 0),
  ];
}

function quote(value: string): string {
  if (!value.includes(",") && !value.includes('"') && !value.includes("\n")) return value;
  return `"${value.replaceAll('"', '""')}"`;
}

export function darwinCsv(rows: string[][]): string {
  return [DARWIN_COLUMNS, ...rows].map((row) => row.map(quote).join(",")).join("\n") + "\n";
}
