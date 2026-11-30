// The state copy of every result region: empty, loading, error and degraded.
// Binds DP-UI §3.7: every template is verbatim; values are filled with renderTemplate.
// The mapping of template to region follows §3.6A (which screen owns the region) and §3.7
// (which template names the case): per-record regions share the record empties, cloud-lane
// regions share the cloud templates, download regions share the offline text.
//
// DP-UI-DASHBOARD WU-DASH-07: the loading-visibility hook below backs every
// dashboard widget's loading state (the skeleton appears only after 400 ms,
// so a fast load never flashes).
import * as React from "react";

export type RegionState = "empty" | "loading" | "error" | "degraded";

/** True once `active` has held for `delayMs`: the skeleton's anti-flash gate. */
export function useLoadingVisible(active: boolean, delayMs = 400): boolean {
  const [visible, setVisible] = React.useState(false);
  React.useEffect(() => {
    if (!active) {
      setVisible(false);
      return;
    }
    const timer = setTimeout(() => setVisible(true), delayMs);
    return () => clearTimeout(timer);
  }, [active, delayMs]);
  return visible;
}

export interface RegionStateText {
  template: string;
  values: Record<string, string | number>;
}

const LOADING: RegionStateText = {
  template: "Reading traits on this device. {step}",
  values: { step: "Downloading the model…" },
};

const OFFLINE: RegionStateText = {
  template: "No connection. Everything you downloaded still works. {retry}.",
  values: { retry: "Reload" },
};

const CLOUD_UNAVAILABLE: RegionStateText = {
  template: "The cloud lane is unavailable. The device lane still works. {retry}.",
  values: { retry: "Reload" },
};

function emptyRecords(dayLog: string): RegionStateText {
  return {
    template: "No records in {dayLog} yet. Confirm a specimen to start the sheet.",
    values: { dayLog },
  };
}

function saveFailed(action: string): RegionStateText {
  return {
    template: "{action} did not save. The kept checklist item is unchanged. Retake the photograph.",
    values: { action },
  };
}

export const REGION_STATES: Record<string, Record<RegionState, RegionStateText>> = {
  "home-hero": {
    empty: emptyRecords("Day 12"),
    loading: LOADING,
    error: OFFLINE,
    degraded: OFFLINE,
  },
  "ready-for-field": {
    empty: {
      template: "No downloads for {day} yet. Choose the floras tonight; the mountain keeps no signal.",
      values: { day: "Today" },
    },
    loading: LOADING,
    error: { template: "No model on this device yet. Download it before you leave.", values: {} },
    degraded: OFFLINE,
  },
  "records-table": {
    empty: emptyRecords("Day 12"),
    loading: LOADING,
    error: saveFailed("Confirm"),
    degraded: OFFLINE,
  },
  "lane-chip": {
    empty: emptyRecords("Day 12"),
    loading: LOADING,
    error: saveFailed("Confirm"),
    degraded: CLOUD_UNAVAILABLE,
  },
  "trait-fit": {
    empty: emptyRecords("Day 12"),
    loading: LOADING,
    error: { template: "No model on this device yet. Download it before you leave.", values: {} },
    degraded: {
      template:
        "Two species still fit. The specimen is sensitive, so the reading stays on this device. Compare them in the plate.",
      values: {},
    },
  },
  "plate": {
    empty: emptyRecords("Day 12"),
    loading: LOADING,
    error: saveFailed("Confirm"),
    degraded: {
      template:
        "Two species still fit. The specimen is sensitive, so the reading stays on this device. Compare them in the plate.",
      values: {},
    },
  },
  "capture-frame-check": {
    empty: emptyRecords("Day 12"),
    loading: LOADING,
    error: saveFailed("Capture"),
    degraded: CLOUD_UNAVAILABLE,
  },
  "sensitive-lane": {
    empty: emptyRecords("Day 12"),
    loading: LOADING,
    error: saveFailed("Confirm"),
    degraded: {
      template:
        "Two species still fit. The specimen is sensitive, so the reading stays on this device. Compare them in the plate.",
      values: {},
    },
  },
  "circle-validations": {
    empty: {
      template: "No validations in {circle} yet. Invite members and validate each other's records.",
      values: { circle: "Alpine circle" },
    },
    loading: LOADING,
    error: saveFailed("Validate"),
    degraded: OFFLINE,
  },
  "lanes-hero": {
    empty: {
      template: "No cloud calls in {range} yet. The share counts from the first call.",
      values: { range: "Today" },
    },
    loading: LOADING,
    error: CLOUD_UNAVAILABLE,
    degraded: {
      template: "The daily cap is reached. Calls resume tomorrow. The device lane still works.",
      values: {},
    },
  },
  "operator-spend": {
    empty: {
      template: "No cloud calls in {range} yet. The share counts from the first call.",
      values: { range: "Today" },
    },
    loading: LOADING,
    error: CLOUD_UNAVAILABLE,
    degraded: {
      template: "The operator paused the cloud lane. Records still work on this device.",
      values: {},
    },
  },
  "flora-browser": {
    empty: {
      template: "No species of {place} in this pack yet. Download the key pack for this area.",
      values: { place: "Bernese Alps" },
    },
    loading: LOADING,
    error: OFFLINE,
    degraded: OFFLINE,
  },
  "map-pins": {
    empty: {
      template: "Nothing recorded in {place} yet. Confirmed records draw their pins here.",
      values: { place: "Bernese Alps" },
    },
    loading: LOADING,
    error: OFFLINE,
    degraded: OFFLINE,
  },
};
