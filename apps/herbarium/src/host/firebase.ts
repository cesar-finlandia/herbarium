// apps/herbarium/src/host/firebase.ts — the Firebase client setup (DP-APP-HOST WU-APP-HOST-07).
//
// The browser initialises App Check and Remote Config from the public environment. A
// missing `NEXT_PUBLIC_FIREBASE_CONFIG` returns null and the host runs with the on-device
// lane only. `NEXT_PUBLIC_APPCHECK_DEBUG=true` is honoured only on localhost; anywhere
// else the App Check port refuses it with `appcheck.debug_refused`.
import { initializeApp } from "firebase/app";
import type { FirebaseApp } from "firebase/app";
import { fetchAndActivate, getRemoteConfig, getString } from "firebase/remote-config";
import { createAppCheckPort } from "@fp/hybrid-inference";
import type { AppCheckPort, RemoteConfigPort } from "@fp/hybrid-inference";

export interface FirebaseHost {
  app: FirebaseApp;
  appCheck: AppCheckPort;
  remoteConfig: RemoteConfigPort;
}

export function initFirebase(env: Record<string, string | undefined>, hostname: string): FirebaseHost | null {
  const raw = env["NEXT_PUBLIC_FIREBASE_CONFIG"];
  if (raw === undefined || raw === "") return null;
  const app = initializeApp(JSON.parse(raw));
  const debug = env["NEXT_PUBLIC_APPCHECK_DEBUG"] === "true";
  const appCheck: AppCheckPort = createAppCheckPort(app, {
    siteKey: env["NEXT_PUBLIC_APPCHECK_SITE_KEY"] ?? "",
    debug,
    hostname,
    ...(env["NEXT_PUBLIC_APPCHECK_DEBUG_TOKEN"] ? { debugToken: env["NEXT_PUBLIC_APPCHECK_DEBUG_TOKEN"] } : {}),
  });
  const remote = getRemoteConfig(app);
  const remoteConfig: RemoteConfigPort = {
    fetchAndActivate: () => fetchAndActivate(remote).then(() => true),
    getString: (key) => getString(remote, key),
  };
  return { app, appCheck, remoteConfig };
}
