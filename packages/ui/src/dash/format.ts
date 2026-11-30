// Number and time formatting for the dashboard widgets. Binds product-ui.spec.md section 12.2.
// No dependency besides the platform's own Intl.

export interface FormatNumberOptions {
  compact?: boolean;
  maximumFractionDigits?: number;
}

/**
 * Intl.NumberFormat("en-US"). compact abbreviates 10000 and above to 12.8k or
 * 1.28M with trailing zeros dropped; below 10000 the full grouped number.
 */
export function formatNumber(value: number, opts: FormatNumberOptions = {}): string {
  if (opts.compact === true && Math.abs(value) >= 10000) {
    const million = Math.abs(value) >= 1_000_000;
    const scaled = value / (million ? 1_000_000 : 1000);
    const decimals = million ? 2 : 1;
    let text = scaled.toFixed(decimals);
    if (text.includes(".")) text = text.replace(/0+$/, "").replace(/\.$/, "");
    return text + (million ? "M" : "k");
  }
  const digits = opts.maximumFractionDigits;
  return new Intl.NumberFormat("en-US", digits === undefined ? undefined : { maximumFractionDigits: digits }).format(value);
}

const DATE_FORMAT = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });

/**
 * "just now" under 45 s; "N min ago" under 60 min; "N h ago" under 24 h;
 * "yesterday" for 24 to 48 h; "Oct 3" beyond that. A future time reads
 * "in N min" or "in N h".
 */
export function relativeTime(iso: string, now: Date = new Date()): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const diffMs = now.getTime() - at.getTime();
  if (diffMs < 0) {
    const aheadMs = -diffMs;
    if (aheadMs < 3_600_000) return `in ${Math.max(1, Math.round(aheadMs / 60_000))} min`;
    return `in ${Math.max(1, Math.round(aheadMs / 3_600_000))} h`;
  }
  if (diffMs < 45_000) return "just now";
  if (diffMs < 3_600_000) return `${Math.max(1, Math.round(diffMs / 60_000))} min ago`;
  if (diffMs < 86_400_000) return `${Math.max(1, Math.floor(diffMs / 3_600_000))} h ago`;
  if (diffMs < 172_800_000) return "yesterday";
  return DATE_FORMAT.format(at);
}
