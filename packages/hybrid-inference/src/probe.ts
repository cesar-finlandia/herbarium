import type { DeviceAvailability, HybridSdk } from "./lanes.js";

export interface CapabilityStatus {
  onDevice: DeviceAvailability;
  canGuaranteeLocal: boolean;
  checkedAt: string;
  reason: string;
}

export const REASONS: Readonly<Record<DeviceAvailability | "thrown", string>> = {
  available: "The on-device model is ready.",
  downloading: "The on-device model is downloading.",
  downloadable: "The on-device model can be downloaded.",
  unavailable: "This browser has no on-device model; the cloud is the only lane.",
  thrown: "The on-device check failed.",
};

export async function probe(sdk: Pick<HybridSdk, "availability">, now: () => string): Promise<CapabilityStatus> {
  let onDevice: DeviceAvailability;
  let reason: string;
  try {
    onDevice = await sdk.availability();
    reason = onDevice === "available" ? REASONS.available : onDevice === "downloading" ? REASONS.downloading : onDevice === "downloadable" ? REASONS.downloadable : REASONS.unavailable;
  } catch {
    onDevice = "unavailable";
    reason = REASONS.thrown;
  }
  return {
    onDevice,
    canGuaranteeLocal: onDevice === "available",
    checkedAt: now(),
    reason,
  };
}
