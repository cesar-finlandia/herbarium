// @fp/chassis excluded — forbidden surfaces
// CHA-04 and CHA-06: none of these surfaces is re-exported; cost_cli is Python and never called at runtime
export const CHASSIS_EXCLUDED_SURFACES: readonly string[] = ["assembly","advisory","provenance","disclosure","submission_hygiene","deck_generation","pitch_scripting","demo_driving","event_profiling","retro","tracking","benchmarking","cost_cli"] as const;
