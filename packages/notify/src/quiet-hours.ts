export function isWithinQuietHours(
  prefs: { timezone: string; quietHours: { start: string; end: string } | null },
  at: Date,
): boolean {
  if (prefs.quietHours === null) return false;
  const { start, end } = prefs.quietHours;
  const parsed = (v: string): number | null => {
    const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(v);
    if (m === null) return null;
    return Number(m[1]) * 60 + Number(m[2]);
  };
  const s = parsed(start);
  const e = parsed(end);
  if (s === null || e === null) return false;
  if (s === e) return false;
  if (!(at instanceof Date) || Number.isNaN(at.getTime())) return false;
  let hourPart: string | undefined;
  let minutePart: string | undefined;
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: prefs.timezone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(at);
    for (const part of parts) {
      if (part.type === "hour") hourPart = part.value;
      if (part.type === "minute") minutePart = part.value;
    }
  } catch {
    return false;
  }
  if (hourPart === undefined || minutePart === undefined) return false;
  const m = Number(hourPart) * 60 + Number(minutePart);
  if (s < e) return s <= m && m < e;
  return m >= s || m < e;
}
