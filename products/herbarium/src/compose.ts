// products/herbarium/src/compose.ts: the server composition root (DP-FOUNDATION).
//
// One function wires every module of the locked topology: the contract object of each module, the lock hash of each contract
// and the provider factories the host is given. This is the only file that names all twelve modules.
import { createModuleHost, TopologySchema } from "@fp/contract";
import type { ModuleContract, ModuleHost, ProductContext, ProviderFactory, Topology } from "@fp/contract";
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
import { contract as checksContract } from "../modules/checks/contract/index.js";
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
import checksLock from "../modules/checks/contract/contract.lock.json" with { type: "json" };
import { provider as vocabProvider } from "../modules/vocab/src/provider.js";
import { provider as keysProvider } from "../modules/keys/src/provider.js";
import { provider as rulesProvider } from "../modules/rules/src/provider.js";
import { provider as recordsProvider } from "../modules/records/src/provider.js";
import { provider as circleProvider } from "../modules/circle/src/provider.js";
import { provider as runsProvider } from "../modules/runs/src/provider.js";
import { provider as placesProvider } from "../modules/places/src/provider.js";
import { provider as settingsProvider } from "../modules/settings/src/provider.js";
import { provider as workspaceProvider } from "../modules/workspace/src/provider.js";
import { provider as webProvider } from "../modules/web/src/provider.js";
import { provider as androidProvider } from "../modules/android/src/provider.js";
import topologyJson from "../topology.json" with { type: "json" };

export const TOPOLOGY: Topology = TopologySchema.parse(topologyJson);

export const CONTRACTS: Record<string, ModuleContract> = {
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
  checks: checksContract,
};

const LOCK_HASHES: Record<string, string> = {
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
  checks: checksLock.hash,
};

export interface ComposeOptions {
  providers: Record<string, ProviderFactory>;
  base: ProductContext<unknown>;
}

export function compose(options: ComposeOptions): ModuleHost {
  const missing = TOPOLOGY.modules
    .map((decl) => decl.id)
    .filter((id) => options.providers[id] === undefined)
    .sort();
  if (missing.length > 0) {
    throw new Error(`compose: no provider for ${missing.join(", ")}`);
  }
  return createModuleHost({ topology: TOPOLOGY, contracts: CONTRACTS, providers: options.providers, base: options.base, lockHashes: LOCK_HASHES });
}

// The real provider factories of the server composition: one per module that has code, and an empty one for `checks`,
// whose module holds only tests. The checks module builds its host from this table (a verification module may import
// `src/compose`, mod/deep-import allows no other way in).
export const serverProviders: Record<string, ProviderFactory> = {
  vocab: vocabProvider,
  keys: keysProvider,
  rules: rulesProvider,
  records: recordsProvider,
  circle: circleProvider,
  runs: runsProvider,
  places: placesProvider,
  settings: settingsProvider,
  workspace: workspaceProvider,
  web: webProvider,
  android: androidProvider,
  checks: () => ({ operations: {} }),
};
