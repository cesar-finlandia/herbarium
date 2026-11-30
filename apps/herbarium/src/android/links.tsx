// The deep-link capability (DP-ANDROID-NATIVE WU-ANDROID-NATIVE-04).
//
// A link to an invitation or to the sign-in opens the app on the right route.
// A path outside the declared prefixes is ignored.
"use client";
import * as React from "react";
import type { ModuleHost } from "@fp/contract";
import { onDeepLink } from "@fp/android-bridge";
import type { HostGlobal } from "@fp/android-bridge";
import { contract as workspaceContract } from "../../../../products/herbarium/modules/workspace/contract/index.js";
import { isAndroidApp } from "./provider.js";

/** The link prefixes of the declaration. */
export const LINK_PREFIXES = ["/signin/verify", "/dashboard"] as const;

/** The hosts of the declaration. */
export const LINK_HOSTS = ["herbarium.example.org"] as const;

function pathOf(route: string): string {
  const query = route.indexOf("?");
  const hash = route.indexOf("#");
  const end = query === -1 ? hash : hash === -1 ? query : Math.min(query, hash);
  return end === -1 ? route : route.slice(0, end);
}

/** The route when its path is inside the declared prefixes, null otherwise. The handler holds no rule. */
export function routeForLink(route: string): string | null {
  const path = pathOf(route);
  for (const prefix of LINK_PREFIXES) {
    if (path === prefix || path.startsWith(`${prefix}/`)) return route;
  }
  return null;
}

export function LinksHandler(props: {
  onRoute: (route: string) => void;
  hosts?: readonly string[];
  globalObject?: HostGlobal;
  inApp?: boolean;
}): null {
  const inApp = props.inApp ?? isAndroidApp();
  const onRoute = props.onRoute;
  const hosts = props.hosts ?? LINK_HOSTS;
  const globalObject = props.globalObject;
  React.useEffect(() => {
    if (!inApp) return;
    return onDeepLink(hosts, (route) => {
      const kept = routeForLink(route);
      if (kept !== null) onRoute(kept);
    }, globalObject);
  }, [inApp, onRoute, hosts, globalObject]);
  return null;
}

/** Opens an invitation link on the circle route and accepts the invitation. The handler holds no rule. */
export async function acceptCircleInvitation(
  host: ModuleHost,
  args: { opId: string; dayLogId: string; invitationId: string },
): Promise<{ members: number } | { error: string }> {
  const api = host.client("web", workspaceContract);
  const answered = await api.manage_circle({
    opId: args.opId,
    dayLogId: args.dayLogId,
    action: "accept",
    invitationId: args.invitationId,
  });
  if (answered.status === "error") return { error: answered.error.userMessage };
  return { members: answered.value.members.length };
}
