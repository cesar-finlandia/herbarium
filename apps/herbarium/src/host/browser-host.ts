// apps/herbarium/src/host/browser-host.ts — the browser host (DP-APP-HOST §5.6).
//
// The page calls every operation through this host: the seven modules a walk needs run
// on the device against the device database, the others go over HTTP to the server host.
// A network failure becomes `module.unavailable`; the circle shows
// `The cloud is not reachable.` and records stay queued on the device.
import { err, makeError } from "@fp/kernel";
import type { Result } from "@fp/kernel";
import type { ModuleHost, ProductContext } from "@fp/contract";
import { getApps } from "firebase/app";
import { BROWSER_TOPOLOGY, composeBrowser } from "../../../../products/herbarium/src/compose.browser.js";
import { createFirestoreSync } from "./firestore-port.js";
import { createSyncStore } from "./sync-store.js";
import { withCloudFiles } from "./cloud-files.js";
import { provider as keys } from "../../../../products/herbarium/modules/keys/src/provider.js";
import { provider as rules } from "../../../../products/herbarium/modules/rules/src/provider.js";
import { provider as records } from "../../../../products/herbarium/modules/records/src/provider.js";
import { provider as runs } from "../../../../products/herbarium/modules/runs/src/provider.js";
import { provider as places } from "../../../../products/herbarium/modules/places/src/provider.js";
import { provider as settings } from "../../../../products/herbarium/modules/settings/src/provider.js";
import { provider as workspace } from "../../../../products/herbarium/modules/workspace/src/provider.js";

export interface BrowserHostDeps {
  base: ProductContext<unknown>;
  fetcher: typeof fetch;
  origin: string;
  // The account the person chose on this device, if any (DP-WEB-06 §2:
  // `herbarium.active_account_v1`). It stays optional so callers that do not
  // choose (pages, older tests) keep working: they simply send no account.
  currentAccountId?: () => string | null;
}

// The browser modules that can call a remote operation. The route attributes the call
// to the local module that declares consuming `<module>.<operation>` in the locked
// topology (C-006 §2); when several declare it the workspace wins, and with no
// declarer the historical `web` caller is sent so the host edge check still applies.
const BROWSER_LOCAL_CALLERS: readonly string[] = [
  "keys",
  "rules",
  "records",
  "runs",
  "places",
  "settings",
  "workspace",
];

// The shape of a module declaration of the topology that is read here (typed on purpose: a clean build resolves the JSON file without its own types).
interface BrowserDecl {
  id: string;
  consumes: { module: string; operations: string[] }[];
}
export function callerFor(module: string, operation: string): string {
  const declared = BROWSER_TOPOLOGY.modules
    .filter((decl: BrowserDecl) => BROWSER_LOCAL_CALLERS.includes(decl.id))
    .filter((decl: BrowserDecl) =>
      decl.consumes.some((edge) => edge.module === module && edge.operations.includes(operation)),
    )
    .map((decl: BrowserDecl) => decl.id);
  if (declared.includes("workspace")) return "workspace";
  if (declared.length === 1) return declared[0] as string;
  return "web";
}

export function createBrowserHost(deps: BrowserHostDeps): ModuleHost {
  // The pages pass bare `fetch` as the fetcher. Invoking it as a method of
  // this deps object would run it with the wrong receiver, which the browser
  // rejects (Illegal invocation) before any request is made — every remote
  // call would then fail as `module.unavailable` with no network trace. Call
  // the fetcher with no receiver so bare `fetch` and test stubs both work.
  const fetcher = deps.fetcher;
  // The server acts on the named account (DP-WEB-06 §2), so every remote call
  // carries it; an anonymous call carries no account and the server falls back
  // to the caller's own account.
  function account(): { account: string } | Record<string, never> {
    const chosen = deps.currentAccountId?.() ?? null;
    return chosen === null ? {} : { account: chosen };
  }
  async function remote(module: string, operation: string, input: unknown): Promise<Result<unknown>> {
    const url = `${deps.origin}/api/modules/${module}/${operation}`;
    let response: Response;
    // DP-WEB-06 §2 + E2E-43 F-43-66: the server acts on the account named by
    // the x-tenant-id header (read by server/session.ts); the body account
    // alone never reached it, so every cross-account call ran on the caller's
    // own tenant and join/read/suggest all missed the circle.
    const chosen = deps.currentAccountId?.() ?? null;
    try {
      response = await fetcher.call(undefined, url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-fp-caller": callerFor(module, operation),
          ...(chosen === null ? {} : { "x-tenant-id": chosen }),
        },
        credentials: "include",
        body: JSON.stringify({ input, ...account() }),
      });
    } catch {
      return err(
        makeError({
          class: "upstream_unavailable",
          code: "module.unavailable",
          userMessage: "The cloud is not reachable.",
          operatorDetail: `createBrowserHost: fetch to ${module}.${operation} failed`,
          retryable: true,
        }),
      );
    }
    return (await response.json()) as Result<unknown>;
  }

  // Sync documents reach the cloud store; everything else stays on the device.
  // `app` is read at the time of a call, after the page's model port has initialised
  // Firebase with App Check. No page changes how it builds its host.
  const sync = createFirestoreSync({
    app: () => getApps()[0] ?? null,
    fetcher: deps.fetcher,
    online: () => navigator.onLine,
  });
  const base: ProductContext<unknown> = {
    ...deps.base,
    files: withCloudFiles(deps.base.files, createSyncStore(sync.port, sync.identity)),
  };

  return composeBrowser({
    local: { keys, rules, records, runs, places, settings, workspace },
    remote,
    base,
  });
}
