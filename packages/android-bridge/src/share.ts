// packages/android-bridge/src/share.ts - content shared into the app from another app (the Android share sheet), with the browser's share target as the fallback.
import { getPlugin, listen } from "./host.js";
import type { HostGlobal, Unsubscribe } from "./host.js";

export interface SharedContent {
  /** The first http or https address found, or null. */
  url: string | null;
  /** The title the other app gave (the subject), or null. */
  title: string | null;
  /** The whole text that was shared, trimmed. */
  text: string;
}

const ADDRESS = /https?:\/\/[^\s<>"']+/i;
const TRAILING = /[.,;:!?)\]}]+$/;

const clean = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
const web = (value: string): string | null => (/^https?:\/\//i.test(value) ? value : null);

/** Turns what an app shared into a url, a title and a text. An address inside the text is found and stripped of closing punctuation. */
export function parseSharedContent(raw: { text?: unknown; subject?: unknown; url?: unknown; title?: unknown }): SharedContent {
  const text = clean(raw.text);
  const given = web(clean(raw.url));
  const found = ADDRESS.exec(text)?.[0].replace(TRAILING, "") ?? null;
  const title = clean(raw.title) || clean(raw.subject);
  return { url: given ?? found, title: title === "" ? null : title, text };
}

/**
 * Calls `handler` for each piece of content shared into the app. In the app the plugin keeps content that arrived before the first listener and delivers it then.
 * In a browser the share target of the web app passes `title`, `text` and `url` in the address; the handler is called once for them.
 */
export function onSharedContent(handler: (content: SharedContent) => void, g?: HostGlobal): Unsubscribe {
  const plugin = getPlugin("ShellShare", g);
  if (plugin !== null) return listen(plugin, "shareReceived", (data) => handler(parseSharedContent({ text: data?.text, subject: data?.subject })));
  const search = (g ?? (globalThis as HostGlobal)).location?.search ?? "";
  const params = new URLSearchParams(search);
  const content = parseSharedContent({ text: params.get("text"), title: params.get("title"), url: params.get("url") });
  if (content.url !== null || content.text !== "") handler(content);
  return () => {};
}

/** A file made by the web side, handed to the Android share sheet. */
export interface SharedFile {
  name: string;
  mime: string;
  bytes: Uint8Array;
}

const toBase64 = (bytes: Uint8Array): string => {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
};

/**
 * Offers a file to the Android share sheet. Returns false when the app has no way to do it (a browser, or a shell without `shareFile`), so the caller can download the file instead.
 * The person closing the sheet is not an error.
 */
export async function shareFile(file: SharedFile, g?: HostGlobal): Promise<boolean> {
  const plugin = getPlugin("ShellShare", g);
  const send = plugin?.shareFile;
  if (typeof send !== "function") return false;
  await (send as (arg: { name: string; mime: string; data: string }) => Promise<unknown>).call(plugin, { name: file.name, mime: file.mime, data: toBase64(file.bytes) });
  return true;
}
