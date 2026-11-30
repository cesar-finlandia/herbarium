// apps/herbarium/src/web-routes.ts: the dashboard route table.
//
// Every URL of the dashboard below /dashboard reaches its page through the catch-all route, which loads the
// row's file and renders its component with the matched params. The first screen, /dashboard, is the Identify page.
import type { ComponentType } from "react";
export interface WebRoute {
  pattern: string;
  load: () => Promise<{ default: ComponentType<{ params: Record<string, string> }> }>;
}
export const WEB_ROUTES: WebRoute[] = [
  { pattern: "/dashboard/finds", load: () => import("./web-finds-page.js").then((m) => ({ default: m.default })) },
  { pattern: "/dashboard/flora", load: () => import("./web-flora-page.js").then((m) => ({ default: m.default })) },
  { pattern: "/dashboard/flora/:id", load: () => import("./web-flora-species-page.js").then((m) => ({ default: m.SpeciesPage })) },
  { pattern: "/dashboard/settings", load: () => import("./web-settings-page.js").then((m) => ({ default: m.default })) },
];
