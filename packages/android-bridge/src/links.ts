// packages/android-bridge/src/links.ts - links that open the app: an https address of one of the app's hosts becomes a path of the web app.
import { getPlugin, listen } from "./host.js";
import type { HostGlobal, Unsubscribe } from "./host.js";

/** The path, query and fragment of an https address whose host is one of `hosts`; null for any other address. */
export function routeOfUrl(url: string, hosts: readonly string[]): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || !hosts.includes(parsed.host)) return null;
  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
}

/**
 * Calls `handler` with the route of each link that opens the app, including the link that started it. In a browser links open the page itself, so nothing is subscribed
 * and the returned function does nothing.
 */
export function onDeepLink(hosts: readonly string[], handler: (route: string) => void, g?: HostGlobal): Unsubscribe {
  const app = getPlugin("App", g);
  if (app === null) return () => {};
  const deliver = (url: unknown): void => {
    const route = typeof url === "string" ? routeOfUrl(url, hosts) : null;
    if (route !== null) handler(route);
  };
  const launch = app.getLaunchUrl;
  if (typeof launch === "function") void Promise.resolve((launch as () => unknown).call(app)).then((result) => deliver((result as { url?: unknown } | null | undefined)?.url));
  return listen(app, "appUrlOpen", (data) => deliver(data?.url));
}
