// packages/android-bridge/src/secure.ts - the app lock (the fingerprint, with the device credential as the fallback) and the device key that lets the fingerprint open one secret.
// Both are available only inside the app (ShellLock and ShellDeviceKey of @fp/android-shell). Nothing here throws: every call returns a result the caller branches on.
import { getPlugin } from "./host.js";
import type { HostGlobal } from "./host.js";

export type LockResult = { ok: true } | { ok: false; reason: "cancelled" | "lockout" | "unavailable" };

export interface AppLock {
  /** Shows the system prompt titled `title` and resolves how it ended. */
  authenticate(title: string): Promise<LockResult>;
}

export type DeviceKeyCode = "locked" | "invalidated" | "no-key" | "bad-input" | "unavailable";
export type DeviceKeyResult<T> = { ok: true; value: T } | { ok: false; code: DeviceKeyCode };

export interface DeviceKey {
  /** Creates the hardware-backed key when the device has none. */
  enroll(): Promise<DeviceKeyResult<true>>;
  /** Wraps a secret with the key. Works for 30 seconds after a successful lock authentication, otherwise `locked`. */
  wrap(plain: Uint8Array): Promise<DeviceKeyResult<Uint8Array>>;
  /** The inverse of wrap, under the same rule. `invalidated` means the lock screen changed and the key was removed: enroll again. */
  unwrap(wrapped: Uint8Array): Promise<DeviceKeyResult<Uint8Array>>;
  /** Deletes the key. */
  remove(): Promise<DeviceKeyResult<true>>;
}

const toBase64 = (bytes: Uint8Array): string => {
  let text = "";
  for (const b of bytes) text += String.fromCharCode(b);
  return btoa(text);
};
const fromBase64 = (text: string): Uint8Array => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const messageOf = (error: unknown): string => (typeof error === "object" && error !== null && "message" in error ? String((error as { message: unknown }).message) : "");

/** The app lock, or null in a browser (the caller then asks for the passphrase). */
export function appLock(g?: HostGlobal): AppLock | null {
  const plugin = getPlugin("ShellLock", g);
  if (plugin === null) return null;
  return {
    async authenticate(title) {
      try {
        await (plugin.authenticate as (o: { title: string }) => Promise<unknown>).call(plugin, { title });
        return { ok: true };
      } catch (error) {
        const m = messageOf(error);
        return { ok: false, reason: m === "cancelled" || m === "lockout" ? m : "unavailable" };
      }
    },
  };
}

const CODES: readonly string[] = ["locked", "invalidated", "no-key", "bad-input"];

/** The device key, or null in a browser. */
export function deviceKey(g?: HostGlobal): DeviceKey | null {
  const plugin = getPlugin("ShellDeviceKey", g);
  if (plugin === null) return null;
  const call = async <T>(method: string, argument: object | undefined, pick: (result: any) => T): Promise<DeviceKeyResult<T>> => {
    try {
      const result = await (plugin[method] as (o?: object) => Promise<unknown>).call(plugin, argument);
      return { ok: true, value: pick(result) };
    } catch (error) {
      const m = messageOf(error);
      return { ok: false, code: CODES.includes(m) ? (m as DeviceKeyCode) : "unavailable" };
    }
  };
  return {
    enroll: () => call("enroll", undefined, () => true as const),
    wrap: (plain) => call("wrap", { plain: toBase64(plain) }, (r) => fromBase64(String(r.wrapped))),
    unwrap: (wrapped) => call("unwrap", { wrapped: toBase64(wrapped) }, (r) => fromBase64(String(r.plain))),
    remove: () => call("remove", undefined, () => true as const),
  };
}
