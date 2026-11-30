// The shared types of the dashboard widget kit. Binds product-ui.spec.md section 12.
import type { DashIconName } from "./icons.generated";

export type Tone = "accent" | "success" | "warning" | "danger" | "degraded" | "neutral";
export type LiveState = "live" | "idle" | "degraded" | "error";
export type WidgetType = "hero" | "kpi" | "area" | "bars" | "ring" | "progress" | "activity" | "table" | "tiles" | "status" | "queue";
export type WidgetState = "ready" | "loading" | "empty" | "error" | "degraded";
export type ArtName = "empty-tray" | "locked-drawer" | "sync-orbit" | "capture-spark" | "no-results";

export interface SeriesPoint {
  label: string;
  value: number;
}

export interface FeedItem {
  id: string;
  kind: DashIconName;
  title: string;
  detail?: string;
  at: string;
  href?: string;
}
