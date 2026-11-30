// apps/herbarium/src/ui/icons.ts — the icon map of DP-UI-DASHBOARD section 3.3,
// verbatim. Every icon in the dashboard comes from this map through the kit's
// `Icon` (or the `icon` prop of the kit's widgets, which renders `Icon`); no
// page invents a glyph. WU-DASH-06 owns this file.
import type { ArtName, DashIconName } from "@fp/ui/dash";

/** Destinations of the product navigation. */
export const ICON_DESTINATION: Record<string, DashIconName> = {
  home: "home",
  records: "list",
  flora: "sprout",
  circle: "users",
  map: "map",
  capture: "camera",
  me: "circleUser",
  identify: "camera",
  finds: "list",
};

/** Organ badges of the flora rows. */
export const ICON_ORGAN: Record<string, DashIconName> = {
  leaf: "leaf",
  flower: "flower2",
  fruit: "grid",
  stem: "activity",
  bark: "list",
  wholePlant: "sprout",
  habitat: "map",
};

/** Status glyphs of the record rows. */
export const ICON_STATUS: Record<string, DashIconName> = {
  confirmed: "check",
  tie: "gitFork",
  awaiting: "search",
  sensitive: "lock",
  queued: "upload",
  offline: "wifiOff",
};

/** Action glyphs. */
export const ICON_ACTION: Record<string, DashIconName> = {
  share: "share2",
  add: "plus",
  close: "x",
  help: "circleHelp",
  flash: "flashlight",
  flip: "refreshCcw",
};

/** Widget header icons, by widget id. */
export const ICON_WIDGET: Record<string, DashIconName> = {
  "home-hero": "target",
  "home-ready": "wifiOff",
  "home-records": "list",
  "home-ties": "gitFork",
  "home-activity": "messageSquare",
  "home-families": "grid",
  "home-pack": "download",
  "rec-hero": "list",
  "rec-table": "list",
  "rec-days": "barChart",
  "rec-ties": "gitFork",
  "flo-hero": "sprout",
  "flo-families": "grid",
  "flo-species": "search",
  "flo-packs": "download",
  "map-hero": "mapPin",
  "map-view": "map",
  "map-areas": "download",
  "cir-hero": "users",
  "cir-activity": "messageSquare",
  "cir-members": "users",
  "lan-hero": "smartphone",
  "lan-calls": "activity",
  "lan-cost": "coins",
  "lan-runs": "list",
  "ops-hero": "coins",
  "ops-trend": "activity",
  "ops-flags": "shield",
  "ops-accounts": "users",
};

/** Empty and locked scenes, by route. */
export const ART_EMPTY: Record<string, ArtName> = {
  records: "empty-tray",
  flora: "no-results",
  map: "no-results",
  readiness: "sync-orbit",
  downloads: "sync-orbit",
  capture: "capture-spark",
  operator: "locked-drawer",
};

/** Every icon id of the map, for the kit-existence test. */
export const ICON_MAP_IDS: DashIconName[] = [
  ...Object.values(ICON_DESTINATION),
  ...Object.values(ICON_ORGAN),
  ...Object.values(ICON_STATUS),
  ...Object.values(ICON_ACTION),
  ...Object.values(ICON_WIDGET),
];



