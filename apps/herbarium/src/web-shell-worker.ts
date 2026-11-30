// The service worker route handler: answers the worker text built from the
// shell plan. The route file src/app/sw.js/route.ts of DP-APP-HOST re-exports
// GET from here.
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  buildAssetPaths,
  precacheList,
  SPECIES_FALLBACK_DOCUMENT,
  SHELL_CACHE,
} from "./web-shell-sw-plan.js";

// The install precaches the real build output so an offline navigation finds
// its chunks. The `.next/static` tree exists only in a production build; with
// no build on disk (dev, tests) the list falls back to the shell routes.
function buildFiles(): string[] {
  try {
    const root = join(process.cwd(), ".next", "static");
    const out: string[] = [];
    const walk = (dir: string, prefix: string): void => {
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) walk(full, `${prefix}${entry}/`);
        else out.push(`_next/static/${prefix}${entry}`);
      }
    };
    walk(root, "");
    return out;
  } catch {
    return [];
  }
}

function workerSource(): string {
  const files = JSON.stringify(precacheList(buildAssetPaths(buildFiles())));
  const cache = JSON.stringify(SHELL_CACHE);
  // The fallback rule is baked in as data: results navigations serve the
  // cached capture shell when their own document is not cached (F-43-47).
  const fallbackPrefix = JSON.stringify("/dashboard/flora");
  const fallbackDocument = JSON.stringify(SPECIES_FALLBACK_DOCUMENT);
  return [
    `const CACHE = ${cache};`,
    `const FILES = ${files};`,
    `const FALLBACK_PREFIX = ${fallbackPrefix};`,
    `const FALLBACK_DOCUMENT = ${fallbackDocument};`,
    `self.addEventListener("install", (event) => {`,
    "  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))" +
      ".then(() => self.skipWaiting()));",
    `});`,
    `self.addEventListener("activate", (event) => {`,
    "  event.waitUntil(self.clients.claim());",
    `});`,
    `self.addEventListener("fetch", (event) => {`,
    `  const url = new URL(event.request.url);`,
    `  if (url.pathname.startsWith("/catalog/")) return;`,
    `  if (url.pathname.startsWith("/api/")) {`,
    `    event.respondWith(fetch(event.request).catch(() => caches.match(event.request)));`,
    `    return;`,
    `  }`,
    `  if (event.request.mode === "navigate") {`,
    "    event.respondWith(caches.match(event.request).then((hit) => {",
    "      if (hit) return hit;",
    "      if (url.pathname.startsWith(FALLBACK_PREFIX + '/')) {",
    "        return caches.match(FALLBACK_DOCUMENT).then((shell) => shell ?? fetch(event.request));",
    "      }",
    "      return fetch(event.request);",
    "    }));",
    `    return;`,
    `  }`,
    `  event.respondWith(caches.match(event.request).then((hit) => hit ?? fetch(event.request)));`,
    `});`,
  ].join("\n");
}

export async function GET(): Promise<Response> {
  return new Response(workerSource(), {
    headers: { "content-type": "text/javascript" },
  });
}
