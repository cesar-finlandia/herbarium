// @vitest-environment jsdom
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
// One test per region and state (DP-UI WU-UI-08): the region renders its empty, loading,
// error and degraded states with the exact texts of §3.7, rendered with renderTemplate.
import { describe, expect, it } from "vitest";
import { renderTemplate } from "@fp/ui/craft";
import { REGION_STATES, type RegionState } from "./states";

const STATES: RegionState[] = ["empty", "loading", "error", "degraded"];

const FRAGMENTS: Record<string, Record<RegionState, string>> = {
  "home-hero": {
    empty: "No records in Day 12 yet.",
    loading: "Reading traits on this device.",
    error: "No connection.",
    degraded: "No connection.",
  },
  "ready-for-field": {
    empty: "No downloads for Today yet.",
    loading: "Reading traits on this device.",
    error: "No model on this device yet.",
    degraded: "No connection.",
  },
  "records-table": {
    empty: "No records in Day 12 yet.",
    loading: "Reading traits on this device.",
    error: "Confirm did not save.",
    degraded: "No connection.",
  },
  "lane-chip": {
    empty: "No records in Day 12 yet.",
    loading: "Reading traits on this device.",
    error: "Confirm did not save.",
    degraded: "The cloud lane is unavailable.",
  },
  "trait-fit": {
    empty: "No records in Day 12 yet.",
    loading: "Reading traits on this device.",
    error: "No model on this device yet.",
    degraded: "Two species still fit.",
  },
  "plate": {
    empty: "No records in Day 12 yet.",
    loading: "Reading traits on this device.",
    error: "Confirm did not save.",
    degraded: "Two species still fit.",
  },
  "capture-frame-check": {
    empty: "No records in Day 12 yet.",
    loading: "Reading traits on this device.",
    error: "Capture did not save.",
    degraded: "The cloud lane is unavailable.",
  },
  "sensitive-lane": {
    empty: "No records in Day 12 yet.",
    loading: "Reading traits on this device.",
    error: "Confirm did not save.",
    degraded: "Two species still fit.",
  },
  "circle-validations": {
    empty: "No validations in Alpine circle yet.",
    loading: "Reading traits on this device.",
    error: "Validate did not save.",
    degraded: "No connection.",
  },
  "lanes-hero": {
    empty: "No cloud calls in Today yet.",
    loading: "Reading traits on this device.",
    error: "The cloud lane is unavailable.",
    degraded: "The daily cap is reached.",
  },
  "operator-spend": {
    empty: "No cloud calls in Today yet.",
    loading: "Reading traits on this device.",
    error: "The cloud lane is unavailable.",
    degraded: "The operator paused the cloud lane.",
  },
  "flora-browser": {
    empty: "No species of Bernese Alps in this pack yet.",
    loading: "Reading traits on this device.",
    error: "No connection.",
    degraded: "No connection.",
  },
  "map-pins": {
    empty: "Nothing recorded in Bernese Alps yet.",
    loading: "Reading traits on this device.",
    error: "No connection.",
    degraded: "No connection.",
  },
};

describe("herbarium region states", () => {
  for (const [regionId, states] of Object.entries(REGION_STATES)) {
    for (const state of STATES) {
      it(`region ${regionId} renders its ${state} state`, () => {
        const text = states[state];
        expect(text, `${regionId}.${state}`).not.toBeUndefined();
        const rendered = renderTemplate(text.template, text.values);
        expect(rendered.length).toBeGreaterThan(0);
        expect(rendered, `${regionId}.${state}`).toContain(FRAGMENTS[regionId][state]);
      });
    }
  }
});
