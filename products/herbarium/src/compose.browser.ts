// products/herbarium/src/compose.browser.ts: the browser composition root (DP-FOUNDATION).
//
// One function builds the module host of the browser: the modules that run on the device (so the app works with no signal) are local,
// every other module is a remote proxy over HTTP. The module checks is never composed in a browser.
import { err, makeError, ok } from "@fp/kernel";
import type { Result } from "@fp/kernel";
import { createModuleHost, TopologySchema } from "@fp/contract";
import type { ModuleContext, ModuleContract, ModuleHost, ProductContext, ProviderFactory, Topology } from "@fp/contract";
import { contract as vocabContract } from "../modules/vocab/contract/index.js";
import { contract as keysContract } from "../modules/keys/contract/index.js";
import { contract as rulesContract } from "../modules/rules/contract/index.js";
import { contract as recordsContract } from "../modules/records/contract/index.js";
import { contract as circleContract } from "../modules/circle/contract/index.js";
import { contract as runsContract } from "../modules/runs/contract/index.js";
import { contract as placesContract } from "../modules/places/contract/index.js";
import { contract as settingsContract } from "../modules/settings/contract/index.js";
import { contract as workspaceContract } from "../modules/workspace/contract/index.js";
import { contract as webContract } from "../modules/web/contract/index.js";
import { contract as androidContract } from "../modules/android/contract/index.js";
import vocabLock from "../modules/vocab/contract/contract.lock.json" with { type: "json" };
import keysLock from "../modules/keys/contract/contract.lock.json" with { type: "json" };
import rulesLock from "../modules/rules/contract/contract.lock.json" with { type: "json" };
import recordsLock from "../modules/records/contract/contract.lock.json" with { type: "json" };
import circleLock from "../modules/circle/contract/contract.lock.json" with { type: "json" };
import runsLock from "../modules/runs/contract/contract.lock.json" with { type: "json" };
import placesLock from "../modules/places/contract/contract.lock.json" with { type: "json" };
import settingsLock from "../modules/settings/contract/contract.lock.json" with { type: "json" };
import workspaceLock from "../modules/workspace/contract/contract.lock.json" with { type: "json" };
import webLock from "../modules/web/contract/contract.lock.json" with { type: "json" };
import androidLock from "../modules/android/contract/contract.lock.json" with { type: "json" };
import topologyJson from "../topology.json" with { type: "json" };

export const BROWSER_TOPOLOGY: Topology = TopologySchema.parse(topologyJson);

const BROWSER_CONTRACTS: Record<string, ModuleContract> = {
  vocab: vocabContract,
  keys: keysContract,
  rules: rulesContract,
  records: recordsContract,
  circle: circleContract,
  runs: runsContract,
  places: placesContract,
  settings: settingsContract,
  workspace: workspaceContract,
  web: webContract,
  android: androidContract,
};

const BROWSER_LOCK_HASHES: Record<string, string> = {
  vocab: vocabLock.hash,
  keys: keysLock.hash,
  rules: rulesLock.hash,
  records: recordsLock.hash,
  circle: circleLock.hash,
  runs: runsLock.hash,
  places: placesLock.hash,
  settings: settingsLock.hash,
  workspace: workspaceLock.hash,
  web: webLock.hash,
  android: androidLock.hash,
};

const BROWSER_LOCAL_MODULES: readonly string[] = ["keys", "rules", "records", "runs", "places", "settings", "workspace"];

export interface ComposeBrowserOptions {
  local: Record<string, ProviderFactory>;
  remote: (module: string, operation: string, input: unknown) => Promise<Result<unknown>>;
  base: ProductContext<unknown>;
}

function remoteProxy(id: string, contract: ModuleContract, remote: ComposeBrowserOptions["remote"]): ProviderFactory {
  return () => {
    const operations: Record<string, (input: unknown, ctx: ModuleContext) => Promise<Result<unknown>>> = {};
    for (const [op, spec] of Object.entries(contract.operations)) {
      if (op === "describe" || op === "health") continue;
      operations[op] = async (input: unknown) => {
        const answer = await remote(id, op, input);
        if (answer.status !== "ok") return answer;
        const parsed = spec.output.safeParse(answer.value);
        if (!parsed.success) {
          return err(makeError({ class: "upstream_unavailable", code: "module.unavailable", userMessage: "The service is temporarily unavailable.", operatorDetail: "remote answer did not match the contract", retryable: false }));
        }
        return ok(parsed.data);
      };
    }
    return { operations };
  };
}

export function composeBrowser(options: ComposeBrowserOptions): ModuleHost {
  const disallowed = Object.keys(options.local).filter((id) => !BROWSER_LOCAL_MODULES.includes(id)).sort();
  if (disallowed.length > 0) {
    throw new Error(`composeBrowser: ${disallowed.join(", ")} cannot run in the browser`);
  }
  const providers: Record<string, ProviderFactory> = {};
  for (const decl of BROWSER_TOPOLOGY.modules) {
    if (decl.id === "checks") continue;
    const local = options.local[decl.id];
    if (local !== undefined) {
      providers[decl.id] = local;
    } else {
      const contract = BROWSER_CONTRACTS[decl.id];
      if (contract === undefined) throw new Error(`composeBrowser: no contract for ${decl.id}`);
      providers[decl.id] = remoteProxy(decl.id, contract, options.remote);
    }
  }
  return createModuleHost({ topology: BROWSER_TOPOLOGY, contracts: BROWSER_CONTRACTS, providers, base: options.base, lockHashes: BROWSER_LOCK_HASHES });
}
