// The camera capability (DP-ANDROID-NATIVE WU-ANDROID-NATIVE-02).
//
// Inside the app the capture screen takes its photographs with the app's
// camera; outside the app this renders nothing and the web capture is
// unchanged. Every taken photograph becomes one `workspace.capture_specimen`
// call; the handler holds no rule.
"use client";
import * as React from "react";
import type { ModuleHost } from "@fp/contract";
import { getPlugin } from "@fp/android-bridge";
import { contract as workspaceContract } from "../../../../products/herbarium/modules/workspace/contract/index.js";
import { isAndroidApp } from "./provider.js";

/** The rationale of the declaration for the camera permission. */
export const CAMERA_RATIONALE =
  "The camera photographs the specimen you want to identify.";

/** Shown when the bridge reports an error; the app keeps working. */
export const CAMERA_BRIDGE_ERROR = "The camera did not answer. Try again in a moment.";

export interface AppPhoto {
  /** JPEG bytes, longest side at most 2048, metadata removed as in the web. */
  bytes: Uint8Array;
  width: number;
  height: number;
}

export type CameraPermission = "needs" | "refused" | "ready";

async function shellPhoto(): Promise<AppPhoto | null> {
  const plugin = getPlugin("Camera");
  const take = plugin?.takePhoto;
  if (typeof take !== "function") return null;
  const photo = (await (take as () => Promise<unknown>).call(plugin)) as {
    jpeg?: unknown;
    width?: unknown;
    height?: unknown;
  } | null;
  if (photo === null || !(photo.jpeg instanceof Uint8Array)) return null;
  return {
    bytes: photo.jpeg,
    width: typeof photo.width === "number" ? photo.width : 1,
    height: typeof photo.height === "number" ? photo.height : 1,
  };
}

export function CameraCapture(props: {
  onPhoto: (photo: AppPhoto) => void;
  inApp?: boolean;
  permission?: CameraPermission;
  requestError?: string | null;
  onRequestPermission?: () => void;
  takePhoto?: () => Promise<AppPhoto | null>;
}): React.JSX.Element | null {
  const inApp = props.inApp ?? isAndroidApp();
  if (!inApp) return null;
  const permission = props.permission ?? "needs";
  const takePhoto = props.takePhoto ?? shellPhoto;
  const [error, setError] = React.useState<string | null>(null);
  if (permission === "refused") {
    return (
      <p>Photographs cannot be taken. Turn it on in the system settings of this app.</p>
    );
  }
  if (permission === "needs") {
    return (
      <div>
        <p>{CAMERA_RATIONALE}</p>
        {props.requestError === null || props.requestError === undefined ? null : (
          <p>{props.requestError}</p>
        )}
        <button type="button" onClick={() => props.onRequestPermission?.()}>
          Allow
        </button>
      </div>
    );
  }
  return (
    <div>
      {error === null ? null : <p>{error}</p>}
      <button
        type="button"
        onClick={() =>
          void takePhoto().then((photo) => {
            if (photo !== null) props.onPhoto(photo);
            else setError(CAMERA_BRIDGE_ERROR);
          })
        }
      >
        Take photograph
      </button>
    </div>
  );
}

/** Converts one taken photograph to one `workspace.capture_specimen` call. The handler holds no rule. */
export async function submitAppPhoto(
  host: ModuleHost,
  args: { opId: string; dayLogId: string; photo: AppPhoto; sensitive: boolean },
): Promise<{ specimenId: string; withheld: boolean } | { error: string }> {
  const api = host.client("web", workspaceContract);
  const captured = await api.capture_specimen({
    opId: args.opId,
    dayLogId: args.dayLogId,
    photos: [
      {
        ref: `app-photo-${args.opId}`,
        organ: "leaf",
        size: { width: args.photo.width, height: args.photo.height },
      },
    ],
    sensitive: args.sensitive,
  });
  if (captured.status === "error") return { error: captured.error.userMessage };
  return { specimenId: captured.value.specimen.id, withheld: captured.value.withheld };
}
