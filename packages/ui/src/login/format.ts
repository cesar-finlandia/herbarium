// @fp/ui login format - deterministic date text
export function formatUtc(d: Date): string {
  return d.toISOString().slice(0, 16).replace("T", " ") + " UTC";
}

export function relativeUse(last: Date | null, now: Date): string {
  if (last === null) return "never used";
  const day = 86400000;
  const startOfUtcDay = (d: Date): number => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  if (startOfUtcDay(last) === startOfUtcDay(now)) return "used today";
  return `used ${Math.floor((now.getTime() - last.getTime()) / day)} days ago`;
}
