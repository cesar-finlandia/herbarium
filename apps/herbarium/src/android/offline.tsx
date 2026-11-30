// The offline-sync capability (DP-ANDROID-NATIVE WU-ANDROID-NATIVE-03).
//
// The day-log works offline and its queue is shown and sent once the network
// returns. Outside the app this renders nothing.
"use client";
import * as React from "react";
import type { ModuleHost } from "@fp/contract";
import { onConnectivity } from "@fp/android-bridge";
import { contract as workspaceContract } from "../../../../products/herbarium/modules/workspace/contract/index.js";
import { isAndroidApp } from "./provider.js";

/** Shown when the notification permission is refused. */
export const OFFLINE_REFUSED =
  "Sync notifications cannot be shown. Turn it on in the system settings of this app.";

/** Shown when an upload fails: the items stay queued. */
export const OFFLINE_UNREACHABLE = "Records will sync when the cloud store is reachable.";

/** The rationale for the notification of the sync result. */
export const OFFLINE_RATIONALE = "The app tells you when your records finish syncing.";

export type OfflinePermission = "needs" | "refused" | "ready";

/** Sends the queued records once, in order. A failure leaves the items queued. */
export async function syncPendingRecords(
  host: ModuleHost,
  opId: string,
): Promise<{ sent: number; pending: number } | { failed: true }> {
  const api = host.client("web", workspaceContract);
  const synced = await api.sync_records({ opId, limit: 25 });
  if (synced.status === "error") return { failed: true };
  return { sent: synced.value.sent, pending: synced.value.pending };
}

export function OfflineSync(props: {
  pending?: number;
  syncFailed?: boolean;
  inApp?: boolean;
  permission?: OfflinePermission;
  onSync?: () => void;
  onRequestPermission?: () => void;
}): React.JSX.Element | null {
  const inApp = props.inApp ?? isAndroidApp();
  const permission = props.permission ?? "ready";
  const onSync = props.onSync;
  React.useEffect(() => {
    if (!inApp) return;
    return onConnectivity((online) => {
      if (online) onSync?.();
    });
  }, [inApp, onSync]);
  if (!inApp) return null;
  if (permission === "refused") return <p>{OFFLINE_REFUSED}</p>;
  if (permission === "needs") {
    return (
      <div>
        <p>{OFFLINE_RATIONALE}</p>
        <button type="button" onClick={() => props.onRequestPermission?.()}>
          Allow
        </button>
      </div>
    );
  }
  if (props.syncFailed === true) return <p>{OFFLINE_UNREACHABLE}</p>;
  const pending = props.pending ?? 0;
  if (pending === 0) return <p>Everything is synced.</p>;
  return <p>{`${pending} items wait to sync.`}</p>;
}
