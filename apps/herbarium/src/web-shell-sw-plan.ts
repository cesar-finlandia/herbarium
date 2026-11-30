// The installable offline shell plan: the cache name, the precache list and
// the web app manifest text. Pure functions.
export const SHELL_CACHE = "herbarium-shell-v1";

const SHELL_ROUTES: readonly string[] = ["/dashboard", "/dashboard/finds", "/dashboard/flora", "/dashboard/settings"];

const ASSET_ENDINGS: readonly string[] = [".js", ".css", ".woff2", ".svg"];

export function precacheList(buildFiles: string[]): string[] {
  const assets = buildFiles.filter((file) =>
    ASSET_ENDINGS.some((ending) => file.endsWith(ending)),
  );
  return [...new Set([...assets, ...SHELL_ROUTES])].sort();
}

// A plant card is one URL per species that the worker cannot precache one by one. Every dashboard route is the same catch-all
// document, so an uncached card navigation falls back to the cached Flora shell, which boots from the real URL and shows the card from the stored text.
export const SPECIES_FALLBACK_DOCUMENT = "/dashboard/flora";
export function fallbackDocument(pathname: string): string | null {
  return pathname.startsWith("/dashboard/flora/") ? SPECIES_FALLBACK_DOCUMENT : null;
}
// The worker lists the build output and keeps the served asset paths: every
// `/_next/static/` file the install precaches so a later offline navigation
// finds its chunks (F-43-47).
export function buildAssetPaths(files: string[]): string[] {
  return files
    .filter(
      (file) =>
        file.startsWith("_next/static/") &&
        ASSET_ENDINGS.some((ending) => file.endsWith(ending)),
    )
    .map((file) => `/${file}`)
    .sort();
}

export function manifestJson(): string {
  return JSON.stringify({
    name: "Herbarium",
    short_name: "Herbarium",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#12181E",
    theme_color: "#12181E",
    icons: [
      { src: "/brand/mark.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/brand/mark-512.png", sizes: "512x512", type: "image/png" },
    ],
  });
}
