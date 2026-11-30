import type { In, Out } from "./types.js";

export function sensitiveStep(input: In<"lane_decision">): Out<"lane_decision"> | null {
  if (!input.sensitive) return null;
  if (input.mode === "only_in_cloud") return { reason: "sensitive_lock", queued: false };
  return { lane: "on_device", reason: "sensitive_lock", queued: false };
}

export function forestStep(input: In<"lane_decision">): Out<"lane_decision"> | null {
  if (input.mode !== "only_on_device") return null;
  return { lane: "on_device", reason: "forest_mode", queued: false };
}

export function cloudOnlyStep(input: In<"lane_decision">): Out<"lane_decision"> | null {
  if (input.mode !== "only_in_cloud") return null;
  if (!input.online) return { reason: "offline", queued: true };
  if (input.capReached) return { reason: "cap_reached", queued: false };
  return { lane: "in_cloud", reason: "device_default", queued: false };
}

export function preferCloudStep(input: In<"lane_decision">): Out<"lane_decision"> | null {
  if (input.mode !== "prefer_in_cloud") return null;
  if (input.online && !input.capReached) {
    return { lane: "in_cloud", reason: "device_default", queued: false };
  }
  if (!input.online) return { lane: "on_device", reason: "offline", queued: false };
  return { lane: "on_device", reason: "cap_reached", queued: false };
}

export function tieStep(input: In<"lane_decision">): Out<"lane_decision"> | null {
  if (input.mode !== "prefer_on_device" || !input.tie) return null;
  if (!input.online) return { reason: "offline", queued: true };
  if (input.capReached) return { reason: "cap_reached", queued: false };
  return { lane: "in_cloud", reason: "tie_escalation", queued: false };
}
