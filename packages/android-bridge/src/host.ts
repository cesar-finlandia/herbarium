// packages/android-bridge/src/host.ts - how the web code finds out whether it runs inside an Android app of @fp/android-shell, and reaches the app's plugins.
//
// Nothing is imported: the Capacitor bridge puts `Capacitor` on the global object of the web view, and this file only describes the small part of it that is used.

export interface NativeListenerHandle { remove(): Promise<void> | void }

/** The shape of a Capacitor plugin as far as the bridge uses it. */
export interface NativePlugin {
  addListener?(event: string, handler: (data: any) => void): Promise<NativeListenerHandle> | NativeListenerHandle;
  [method: string]: unknown;
}

/** The global object of the web view, as far as the bridge reads it. */
export interface HostGlobal {
  Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string; Plugins?: Record<string, NativePlugin | undefined> };
  location?: { search: string };
  navigator?: { onLine?: boolean };
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

export type Unsubscribe = () => void;

const hostOf = (g?: HostGlobal): HostGlobal => g ?? (globalThis as HostGlobal);

/** True inside the Android app, false in a browser. */
export function isInApp(g?: HostGlobal): boolean {
  const cap = hostOf(g).Capacitor;
  return cap?.isNativePlatform?.() === true && cap.getPlatform?.() === "android";
}

/** The plugin of the app with this name (for example ShellShare), or null in a browser or when the app does not have it. */
export function getPlugin(name: string, g?: HostGlobal): NativePlugin | null {
  if (!isInApp(g)) return null;
  return hostOf(g).Capacitor?.Plugins?.[name] ?? null;
}

/** Subscribes to an event of a plugin and returns the function that ends the subscription. The listener handle arrives later; ending before it arrives still removes it. */
export function listen(plugin: NativePlugin, event: string, handler: (data: any) => void): Unsubscribe {
  let ended = false;
  let handle: NativeListenerHandle | null = null;
  void Promise.resolve(plugin.addListener?.(event, handler)).then((h) => {
    handle = h ?? null;
    if (ended) void handle?.remove();
  });
  return () => {
    ended = true;
    void handle?.remove();
  };
}
