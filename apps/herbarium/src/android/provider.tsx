// The Android provider (DP-ANDROID-NATIVE WU-ANDROID-NATIVE-01).
//
// Detects the app through `@fp/android-bridge` and exposes that detection to
// the tree. Outside the app every capability is absent and the web behaves
// exactly as before: the provider renders only its children.
"use client";
import * as React from "react";
import { isInApp } from "@fp/android-bridge";
import { OfflineSync } from "./offline.js"; /* DP-ANDROID-NATIVE WU-03: the offline queue inside the app */
import { LinksHandler } from "./links.js"; /* DP-ANDROID-NATIVE WU-04: the deep-link handler inside the app */

// The exact bridge entry this plan consumes (DP-ANDROID-NATIVE §4).
export {
  isInApp,
  getPlugin,
  listen,
  onSharedContent,
  onDeepLink,
  isOnline,
  onConnectivity,
  shareFile,
} from "@fp/android-bridge";

/** True inside the Android app, false in a browser. The bridge never throws; the guard is for test doubles. */
export function isAndroidApp(): boolean {
  try {
    return isInApp();
  } catch {
    return false;
  }
}

const AndroidContext = React.createContext<boolean>(false);

/** True inside the Android app, false in a browser. */
export function useAndroid(): boolean {
  return React.useContext(AndroidContext);
}

export function AndroidProvider(props: {
  children: React.ReactNode;
  inApp?: boolean;
  onRoute?: (route: string) => void;
}): React.JSX.Element {
  const inApp = props.inApp ?? isAndroidApp();
  const onRoute = props.onRoute ?? ((route: string) => window.location.assign(route));
  return (
    <AndroidContext.Provider value={inApp}>
      {props.children}
      {inApp ? (
        <>
          <OfflineSync inApp={true} />
          <LinksHandler inApp={true} onRoute={onRoute} />
        </>
      ) : null}
    </AndroidContext.Provider>
  );
}
