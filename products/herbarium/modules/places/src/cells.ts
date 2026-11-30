const CELL = /^g(\d+):(\d+):(\d+)$/;

export function cellOf(latE5: number, lonE5: number, step: number): string {
  return `g${step}:${Math.floor(latE5 / step)}:${Math.floor(lonE5 / step)}`;
}

export function parseCell(cell: string): { step: number; i: number; j: number } | null {
  const match = CELL.exec(cell);
  if (match === null) return null;
  return { step: Number(match[1]), i: Number(match[2]), j: Number(match[3]) };
}

export function wideStep(config: Readonly<Record<string, unknown>>): number {
  const km = config["coarse_cell_km"];
  const valid = typeof km === "number" && km >= 1 ? km : 10;
  return Math.max(1000, Math.round((valid / 111) * 100000));
}
