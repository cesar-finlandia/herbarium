type Mode =
  | "prefer_on_device"
  | "only_on_device"
  | "prefer_in_cloud"
  | "only_in_cloud";

export function chooseMode(forestMode: boolean, defaultLane: Mode): Mode {
  if (forestMode) return "only_on_device";
  return defaultLane;
}

export function laneState(paused: boolean, reason: string): string {
  if (paused && reason === "offline") return "Paused by the operator";
  if (reason === "offline") return "Cloud unavailable";
  if (reason === "cap_reached") return "Daily cap reached";
  return "";
}
