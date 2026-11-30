// @fp/ui/dash - the dashboard widget kit. Binds product-ui.spec.md section 12.
// A product composes these widgets and never draws its own.
export * from "./types";
export { Icon, type IconProps } from "./Icon";
export { formatNumber, relativeTime, type FormatNumberOptions } from "./format";
export { useCountUp, usePrefersReducedMotion, type CountUpOptions } from "./motion";
export { CountUp, type CountUpProps } from "./CountUp";
export {
  Bento, EmptyState, Skeleton, Widget, WidgetBoundary, useInWidgetSlot,
  type WidgetBoundaryProps, type WidgetEmpty, type WidgetProps,
} from "./Widget";
export { DashboardRoute, type DashboardRouteProps } from "./DashboardRoute";
export { LiveDot, type LiveDotProps } from "./LiveDot";
export { Art, type ArtProps } from "./Art";
export { Sparkline, TONE_VARS, toneStyle, type SparklineProps } from "./Sparkline";
export { useChartBox, chartFallback, type ChartBox } from "./measure";
export { AreaChart, type AreaChartProps } from "./AreaChart";
export { BarChart, type BarChartProps } from "./BarChart";
export { Ring, ringPercent, type RingProps } from "./Ring";
export { ProgressBar, SegmentedBar, type ProgressBarProps, type Segment, type SegmentedBarProps } from "./Progress";
export { Delta, type DeltaProps } from "./Delta";
export { HeroWidget, type HeroWidgetProps } from "./HeroWidget";
export { StatCard, type StatCardProps } from "./StatCard";
export { ActivityFeed, type ActivityFeedProps } from "./ActivityFeed";
export { StatusWidget, type StatusWidgetProps } from "./StatusWidget";
export { GlyphTile, TilesGrid, fnv1a, type GlyphTileProps, type TileItem, type TilesGridProps } from "./Tiles";
export { DASH_ICON_NODES, type DashIconName } from "./icons.generated";
export { DASHBOARD_AUDIT_SOURCE } from "./dashboard-audit";
export { QueueCalendar, type QueueCalendarProps, type QueueCalendarLabels } from "./QueueCalendar";
export {
  NotificationBell, NotificationCenter,
  type NotificationBellProps, type NotificationCenterLabels, type NotificationCenterProps,
} from "./NotificationCenter";
export {
  dayHeading, groupNotices, unreadCount,
  type NoticeFilter, type NoticeGroup, type NoticeItem, type NoticeTone,
} from "./notification-model";
export {
  buildCalendarModel, checkMove, nextFreeSlot, shiftLocal, dayKey,
  type QueueItem, type CalendarView, type QueueStatus, type CalendarModel, type MoveRefusal,
} from "./queue-model";
export {
  applyFilters, serializeFilters, parseFilters, addView, removeView, MAX_SAVED_VIEWS,
  type FilterField, type FilterKind, type FilterState, type DateRangeValue, type SavedView, type ViewRefusal,
} from "./filter-model";
export { FilterBar, type FilterBarProps, type FilterBarLabels } from "./FilterBar";
export {
  ComposerShell, CharBudgets, PreviewFrame,
  type ComposerShellProps, type ComposerAction, type CharBudgetsProps, type PreviewFrameProps,
} from "./Composer";
export { measure, measureAll, type BudgetRule, type BudgetResult } from "./composer-model";
export { MoreNumbers, splitWidgets, worthShowing, type Placement, type PlaceableWidget, type PlacementOptions } from "./placement";
