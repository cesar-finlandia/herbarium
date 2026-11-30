// The catalog of plants (CORE-27, CORE-38): files made by `products/herbarium/scripts/catalog` from open sources and served under /catalog.
//   /catalog/index.json          every species: key, scientific name, common names, family, rule count, photo count
//   /catalog/species/<key>.json  one species: names, description, facts, trait rules with their quotes, photographs with credits, links
// The app ships text only. Each photograph is an address on Wikimedia Commons, loaded when a plant card is opened.
// The text of every plant is kept on the device (Cache API) once it has been read, so a card opens offline.
export type CatalogPhoto = {
  url: string;
  organ: string;
  credit: string;
  artist: string;
  licence: string;
  licenceUrl: string;
  sourcePage: string;
};
export type CatalogRule = { organ: string; trait: string; value: string; quote: string };
export type CatalogEntry = {
  gbifKey: number;
  scientificName: string;
  authority: string;
  family: string;
  genus: string;
  commonNames: { fi: string[]; sv: string[]; en: string[] };
  description: { summary: string; sections: Record<string, string> } | null;
  source: { name: string; url: string; finnishUrl: string | null; licence: string; licenceUrl: string; retrieved: string } | null;
  rules: CatalogRule[];
  facts: Record<string, string>;
  photos: CatalogPhoto[];
  moreInfo: { label: string; url: string }[];
};
export type IndexItem = { k: number; s: string; c: string[]; f: string; r: number; p: number };
export type CatalogIndex = { version: number; built: string; species: IndexItem[] };

export function catalogBase(): string {
  return process.env.NEXT_PUBLIC_CATALOG_BASE ?? "/catalog";
}
const TEXT_CACHE = "herbarium-catalog-text-v1";

// Network first so a new catalog replaces the old one; the stored copy answers when the network does not.
export async function fetchStored(url: string, fetcher: typeof fetch = fetch): Promise<Response | null> {
  const store = typeof caches === "undefined" ? null : await caches.open(TEXT_CACHE).catch(() => null);
  try {
    const response = await fetcher(url);
    if (response.ok) {
      if (store !== null) await store.put(url, response.clone()).catch(() => undefined);
      return response;
    }
  } catch {
    // Offline or unreachable: fall through to the stored copy.
  }
  if (store === null) return null;
  return (await store.match(url)) ?? null;
}

let storing = false;
// Starts the background read once per page load, unless the person asked the browser to save data.
export function startStoringText(index: CatalogIndex): void {
  if (storing || typeof navigator === "undefined") return;
  const connection = (navigator as { connection?: { saveData?: boolean } }).connection;
  if (connection?.saveData === true) return;
  storing = true;
  const run = (): void => {
    void storeAllText(index).finally(() => {
      storing = false;
    });
  };
  const idle = (globalThis as { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback;
  if (idle === undefined) setTimeout(run, 3000);
  else idle(run);
}

// Reads the text of every plant into the device store, a few at a time, while online. Returns how many it stored.
export async function storeAllText(
  index: CatalogIndex,
  options: { fetcher?: typeof fetch; online?: () => boolean; stop?: () => boolean; batch?: number } = {},
): Promise<number> {
  const fetcher = options.fetcher ?? fetch;
  const online = options.online ?? (() => navigator.onLine);
  const batch = options.batch ?? 12;
  if (typeof caches === "undefined") return 0;
  const store = await caches.open(TEXT_CACHE);
  let stored = 0;
  for (let at = 0; at < index.species.length; at += batch) {
    if (!online() || options.stop?.() === true) break;
    const slice = index.species.slice(at, at + batch);
    await Promise.all(
      slice.map(async (item) => {
        const url = `${catalogBase()}/species/${item.k}.json`;
        if ((await store.match(url)) !== undefined) return;
        try {
          const response = await fetcher(url);
          if (response.ok) {
            await store.put(url, response);
            stored += 1;
          }
        } catch {
          // The next visit continues where this one stopped.
        }
      }),
    );
  }
  return stored;
}

let indexCache: CatalogIndex | null = null;
let indexPending: Promise<CatalogIndex | null> | null = null;

function isIndex(value: unknown): value is CatalogIndex {
  return typeof value === "object" && value !== null && Array.isArray((value as { species?: unknown }).species);
}

export async function loadIndex(fetcher: typeof fetch = fetch): Promise<CatalogIndex | null> {
  if (indexCache !== null) return indexCache;
  if (indexPending !== null) return indexPending;
  indexPending = (async () => {
    try {
      const response = await fetchStored(`${catalogBase()}/index.json`, fetcher);
      if (response === null || !response.ok) return null;
      const body: unknown = await response.json();
      if (!isIndex(body)) return null;
      indexCache = body;
      return body;
    } catch {
      return null;
    } finally {
      indexPending = null;
    }
  })();
  return indexPending;
}

export function resetCatalogCache(): void {
  indexCache = null;
  indexPending = null;
}

export async function loadEntry(key: number, fetcher: typeof fetch = fetch): Promise<CatalogEntry | null> {
  try {
    const response = await fetchStored(`${catalogBase()}/species/${key}.json`, fetcher);
    if (response === null) return null;
    const body = (await response.json()) as CatalogEntry;
    return typeof body === "object" && body !== null && typeof body.scientificName === "string" ? body : null;
  } catch {
    return null;
  }
}

function fold(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

export function displayName(item: { c: string[]; s: string }): string {
  return item.c[0] ?? item.s;
}

// Order: the scientific name equals the query; starts with it; a common name has a word that starts with it; a name contains it.
// Inside a group the species with trait rules come first, then the shorter scientific name.
export function searchIndex(index: CatalogIndex, query: string, limit: number): IndexItem[] {
  const q = fold(query);
  if (q === "") return [];
  const scored: { item: IndexItem; group: number }[] = [];
  for (const item of index.species) {
    const sci = fold(item.s);
    const commons = item.c.map(fold);
    let group = 0;
    if (sci === q) group = 4;
    else if (sci.startsWith(q)) group = 3;
    else if (commons.some((name) => name.split(/[\s-]+/).some((word) => word.startsWith(q)) || name.startsWith(q))) group = 2;
    else if (sci.includes(q) || commons.some((name) => name.includes(q))) group = 1;
    if (group > 0) scored.push({ item, group });
  }
  scored.sort((a, b) => b.group - a.group || Number(b.item.r > 0) - Number(a.item.r > 0) || a.item.s.length - b.item.s.length);
  return scored.slice(0, limit).map((entry) => entry.item);
}

// The index item of a scientific name as a model writes it: exact, then without authority or subspecies words.
export function findByScientificName(index: CatalogIndex, name: string): IndexItem | null {
  const wanted = fold(name).replace(/\s+/g, " ");
  if (wanted === "") return null;
  const exact = index.species.find((item) => fold(item.s) === wanted);
  if (exact !== undefined) return exact;
  const words = wanted.split(" ");
  const binomial = words.slice(0, 2).join(" ");
  if (words.length < 2) return null;
  return index.species.find((item) => fold(item.s) === binomial) ?? null;
}
