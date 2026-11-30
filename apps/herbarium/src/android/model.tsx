// The hybrid-inference capability (DP-ANDROID-NATIVE WU-ANDROID-NATIVE-06).
//
// The model port of the app uses the on-device model through the Android
// plugin and shows its state. Outside the app the Firebase SDK is used and
// this screen says so honestly.
"use client";
import * as React from "react";
import type { HybridSdk } from "@fp/hybrid-inference";
import { hybridInference } from "@fp/android-bridge/hybrid";
import type { HybridInference, HybridStatus } from "@fp/android-bridge/hybrid";
import { createAndroidSdk } from "../host/android-sdk.js";
import { isAndroidApp } from "./provider.js";

/** Shown when the on-device model is refused. */
export const MODEL_REFUSED =
  "The on-device model cannot run on this phone. Calls use the cloud when you allow it.";

/** Shown when the plugin answers busy or quota. */
export const MODEL_BUSY = "The phone is busy. Try again in a moment.";

/** The rationale for running the model on this phone. */
export const MODEL_RATIONALE = "The app identifies specimens on this phone when you allow it.";

export type ModelPermission = "needs" | "refused" | "ready";

/** The status words of `status()`, for the readiness list. */
export const MODEL_STATUSES: readonly HybridStatus[] = [
  "available",
  "downloadable",
  "downloading",
  "unavailable",
];

/**
 * Selects the SDK of the model port: `hybridInference()` of the bridge gives
 * `createAndroidSdk`, otherwise the Firebase SDK. Outside the app the Firebase
 * SDK is always used.
 */
export function selectModelSdk(opts: {
  firebaseSdk: HybridSdk;
  hybrid?: HybridInference | null;
}): HybridSdk {
  const hybrid = opts.hybrid === undefined ? hybridInference() : opts.hybrid;
  if (hybrid === null) return opts.firebaseSdk;
  return createAndroidSdk(hybrid);
}

export function ModelStatus(props: {
  inApp?: boolean;
  permission?: ModelPermission;
  status?: HybridStatus;
  progressBytes?: number | null;
  failure?: "busy" | "quota" | null;
  onRequestPermission?: () => void;
  onDownload?: () => void;
}): React.JSX.Element | null {
  const inApp = props.inApp ?? isAndroidApp();
  if (!inApp) return <p>This works in the Herbarium app.</p>;
  const permission = props.permission ?? "ready";
  if (permission === "refused") return <p>{MODEL_REFUSED}</p>;
  if (permission === "needs") {
    return (
      <div>
        <p>{MODEL_RATIONALE}</p>
        <button type="button" onClick={() => props.onRequestPermission?.()}>
          Allow
        </button>
      </div>
    );
  }
  if (props.failure === "busy" || props.failure === "quota") return <p>{MODEL_BUSY}</p>;
  const status = props.status ?? "unavailable";
  return (
    <div>
      <p>{`Model: ${status}`}</p>
      {status === "downloading" && props.progressBytes !== null && props.progressBytes !== undefined ? (
        <p>{`Downloading… ${props.progressBytes} bytes`}</p>
      ) : null}
      {status === "downloadable" ? (
        <button type="button" onClick={() => props.onDownload?.()}>
          Download the model
        </button>
      ) : null}
    </div>
  );
}
