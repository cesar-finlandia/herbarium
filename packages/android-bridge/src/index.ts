// packages/android-bridge/src/index.ts - the public entry of @fp/android-bridge: the web side of the capabilities of an Android app (shared content, links, connectivity, push,
// the app lock and the device key), with a fallback in a browser. It imports nothing. 12 functions: the limit of reuse-first.spec.md section 4.
export { isInApp, getPlugin, listen } from "./host.js";
export type { HostGlobal, NativePlugin, NativeListenerHandle, Unsubscribe } from "./host.js";
export { parseSharedContent, onSharedContent, shareFile } from "./share.js";
export type { SharedContent, SharedFile } from "./share.js";
export { routeOfUrl, onDeepLink } from "./links.js";
export { isOnline, onConnectivity } from "./connectivity.js";
export { push } from "./push.js";
export type { Push } from "./push.js";
export { appLock, deviceKey } from "./secure.js";
export type { AppLock, LockResult, DeviceKey, DeviceKeyCode, DeviceKeyResult } from "./secure.js";
