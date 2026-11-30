// products/herbarium/android/scenarios/T0-launch.scenario.mjs - the first launch: install the debug build, start it, wait until its web view shows the product.
// It is run by `pnpm product android scenarios herbarium --target emulator --tier T0`.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export const APK = "products/herbarium/android/generated/android/app/build/outputs/apk/debug/app-debug.apk";
export const DECLARATION = "products/herbarium/android/declaration.json";
export const TIMEOUT_MS = 60000;

/**
 * @param {{adb: any, serial: string, packageName: string, webview: () => Promise<string>, fetchJson: (url: string) => Promise<any>, sleep: (ms: number) => Promise<void>, now?: () => number, repoRoot?: string, timeoutMs?: number}} ctx
 * @returns {Promise<{ms: number, url: string}>} how long the product took to appear, and the address it shows
 */
export async function launchApp({ adb, serial, packageName, webview, fetchJson, sleep, now = Date.now, repoRoot = process.cwd(), timeoutMs = TIMEOUT_MS }) {
  const apk = path.join(repoRoot, APK);
  if (!existsSync(apk)) throw new Error(`${APK} does not exist: run pnpm --filter @fp/herbarium android:build first`);
  const installed = adb.install(serial, apk);
  if (installed.status !== 0) throw new Error(`install failed: ${String(installed.stderr ?? installed.stdout ?? "").trim()}`);
  const debugUrl = JSON.parse(readFileSync(path.join(repoRoot, DECLARATION), "utf8")).webUrl.debug;
  // A localhost debug origin is the phone itself: point its loopback at the host port
  // (the tooling runner does the same at every run start; T0 repeats it because it
  // installs, and a reboot clears reverses). 10.0.2.2 needs no reverse and skips this.
  const debugHost = new URL(debugUrl).hostname;
  if (["localhost", "127.0.0.1", "[::1]"].includes(debugHost)) {
    const spec = `tcp:${new URL(debugUrl).port || "80"}`;
    const reversed = adb.reverse(serial, spec, spec);
    if (reversed.status !== 0) throw new Error(`adb reverse ${spec} failed: ${String(reversed.stderr ?? reversed.stdout ?? "").trim().slice(0, 200)}`);
  }
  const started = adb.shell(serial, "monkey", "-p", packageName, "-c", "android.intent.category.LAUNCHER", "1");
  if (started.status !== 0) throw new Error(`${packageName} did not start`);
  const begun = now();
  for (;;) {
    try {
      const pages = await fetchJson(`${await webview()}/json`);
      const page = pages.find((p) => p.type === "page" && typeof p.url === "string" && p.url.startsWith(debugUrl));
      if (page !== undefined) return { ms: now() - begun, url: page.url };
    } catch {
      // the app is not running yet, or its web view is not listening yet: try again until the time is up
    }
    if (now() - begun >= timeoutMs) throw new Error(`the app did not show ${debugUrl} within ${timeoutMs} ms`);
    await sleep(1000);
  }
}

export const scenario = {
  id: "T0-launch",
  title: "The debug build installs, starts and shows the product",
  tier: "T0",
  targets: ["emulator"],
  run: (ctx) =>
    launchApp({
      ...ctx,
      fetchJson: async (url) => (await fetch(url)).json(),
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    }),
};
