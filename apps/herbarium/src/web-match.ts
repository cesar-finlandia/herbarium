// apps/herbarium/src/web-match.ts — one pure function resolves every dashboard URL (DP-APP-HOST §5.10).
//
// The path is split on `/` after removing a trailing slash. A pattern matches when it has
// the same number of segments and every segment is equal or starts with `:` (the segment
// then gives the parameter of that name). Among several matching patterns the one with
// the fewest `:` segments wins (so `/dashboard/flora/import` beats `/dashboard/flora/:id`).
export interface RouteMatch {
  pattern: string;
  params: Record<string, string>;
}

export function matchRoute(path: string, patterns: string[]): RouteMatch | null {
  const stripped = path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
  const parts = stripped.split("/");
  let best: RouteMatch | null = null;
  let bestWildcards = Number.POSITIVE_INFINITY;
  for (const pattern of patterns) {
    const segments = pattern.split("/");
    if (segments.length !== parts.length) continue;
    const params: Record<string, string> = {};
    let wildcards = 0;
    let matched = true;
    for (let index = 0; index < segments.length; index++) {
      const segment = segments[index] as string;
      const part = parts[index] as string;
      if (segment.startsWith(":")) {
        params[segment.slice(1)] = part;
        wildcards += 1;
      } else if (segment !== part) {
        matched = false;
        break;
      }
    }
    if (matched && wildcards < bestWildcards) {
      best = { pattern, params };
      bestWildcards = wildcards;
    }
  }
  return best;
}
