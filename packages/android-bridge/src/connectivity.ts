// packages/android-bridge/src/connectivity.ts - the network coming back or going away: the app's plugin inside the app, the browser's own events otherwise.
import { getPlugin, listen } from "./host.js";
import type { HostGlobal, Unsubscribe } from "./host.js";

/** True unless the web view says it is offline. */
export function isOnline(g?: HostGlobal): boolean {
  return (g ?? (globalThis as HostGlobal)).navigator?.onLine !== false;
}

/** Calls `handler(true)` when the network returns and `handler(false)` when it goes away. */
export function onConnectivity(handler: (online: boolean) => void, g?: HostGlobal): Unsubscribe {
  const plugin = getPlugin("ShellConnectivity", g);
  if (plugin !== null) {
    const stopOnline = listen(plugin, "online", () => handler(true));
    const stopOffline = listen(plugin, "offline", () => handler(false));
    return () => {
      stopOnline();
      stopOffline();
    };
  }
  const target = g ?? (globalThis as HostGlobal);
  const up = (): void => handler(true);
  const down = (): void => handler(false);
  target.addEventListener?.("online", up);
  target.addEventListener?.("offline", down);
  return () => {
    target.removeEventListener?.("online", up);
    target.removeEventListener?.("offline", down);
  };
}
