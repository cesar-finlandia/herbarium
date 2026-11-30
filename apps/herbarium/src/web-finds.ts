// The finds list: what the person identified, kept on the device (localStorage). Newest first, at most 200.
export type Find = { id: string; at: string; title: string; scientific: string; key: number | null; thumb: string };

const KEY = "herbarium.finds";
const LIMIT = 200;

export function loadFinds(storage: Pick<Storage, "getItem"> = localStorage): Find[] {
  try {
    const raw: unknown = JSON.parse(storage.getItem(KEY) ?? "[]");
    return Array.isArray(raw) ? (raw as Find[]).filter((f) => typeof f?.id === "string" && typeof f.title === "string") : [];
  } catch {
    return [];
  }
}

export function saveFind(find: Find, storage: Pick<Storage, "getItem" | "setItem"> = localStorage): void {
  const next = [find, ...loadFinds(storage).filter((f) => f.id !== find.id)].slice(0, LIMIT);
  try {
    storage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage full or blocked: the find is shown on screen but not kept.
  }
}

export function removeFind(id: string, storage: Pick<Storage, "getItem" | "setItem"> = localStorage): Find[] {
  const next = loadFinds(storage).filter((f) => f.id !== id);
  try {
    storage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Nothing to do: the list stays as it was.
  }
  return next;
}
