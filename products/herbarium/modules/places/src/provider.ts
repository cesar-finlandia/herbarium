import type { ModuleContext, ProviderFactory, ProviderImpl } from "@fp/contract";
import { areaPackPlan } from "./op-area-pack-plan.js";
import { clusterPins } from "./op-cluster-pins.js";
import { coarsePoint } from "./op-coarse-point.js";
import { pinsForView } from "./op-pins-for-view.js";
import { placeSpecimen } from "./op-place-specimen.js";
import { sensitivePolicy } from "./op-sensitive-policy.js";
import { stripExifRules } from "./op-strip-exif-rules.js";

export const provider: ProviderFactory = (ctx: ModuleContext): ProviderImpl => ({
  operations: {
    strip_exif_rules: (input, invocation) =>
      stripExifRules(invocation ?? ctx, input as never),
    coarse_point: (input, invocation) => coarsePoint(invocation ?? ctx, input as never),
    pins_for_view: (input, invocation) => pinsForView(invocation ?? ctx, input as never),
    cluster_pins: (input, invocation) => clusterPins(invocation ?? ctx, input as never),
    area_pack_plan: (input, invocation) => areaPackPlan(invocation ?? ctx, input as never),
    sensitive_policy: (input, invocation) =>
      sensitivePolicy(invocation ?? ctx, input as never),
    place_specimen: (input, invocation) => placeSpecimen(invocation ?? ctx, input as never),
  },
});
