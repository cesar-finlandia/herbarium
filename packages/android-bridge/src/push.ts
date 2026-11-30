// packages/android-bridge/src/push.ts - push notifications: the device token and the tap on a notification. Available only inside the app (ShellPush of @fp/android-shell).
import { getPlugin, listen } from "./host.js";
import type { HostGlobal, Unsubscribe } from "./host.js";

export interface Push {
  /** The token of this device for the push service, or null when the service gave none. */
  getToken(): Promise<string | null>;
  /** Calls `handler` with the route the server put in the notification, when the person taps it (also for the notification that started the app). */
  onTap(handler: (route: string) => void): Unsubscribe;
}

/** The push capability of the app, or null in a browser (the web app then uses its own Web Push registration). */
export function push(g?: HostGlobal): Push | null {
  const plugin = getPlugin("ShellPush", g);
  if (plugin === null) return null;
  return {
    async getToken() {
      try {
        const result = (await (plugin.getToken as () => Promise<{ token?: unknown }>).call(plugin)) ?? {};
        return typeof result.token === "string" && result.token !== "" ? result.token : null;
      } catch {
        return null;
      }
    },
    onTap(handler) {
      return listen(plugin, "pushTap", (data) => {
        if (typeof data?.route === "string" && data.route !== "") handler(data.route);
      });
    },
  };
}
