import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { contract as circleContract } from "../../circle/contract/index.js";
import { contract as keysContract } from "../../keys/contract/index.js";
import { contract as placesContract } from "../../places/contract/index.js";
import { contract as recordsContract } from "../../records/contract/index.js";
import { contract as rulesContract } from "../../rules/contract/index.js";
import { contract as runsContract } from "../../runs/contract/index.js";
import { contract as settingsContract } from "../../settings/contract/index.js";
import { contract } from "../contract/index.js";
import { provider } from "../src/provider.js";
import { moduleContext } from "./support/context.js";

const expected = ["browse_flora", "capture_specimen", "collaborate_circle", "compare_lanes", "compare_taxa", "confirm_record", "delete_account", "download_pack", "export_records", "field_readiness", "home_model", "identify_specimen", "import_key", "list_circles", "list_day_logs", "list_flora_packs", "list_shared", "manage_account", "manage_circle", "manage_outing", "manage_records", "map_records", "measure_proof", "operate_platform", "read_record", "read_shared_record", "read_species", "reject_record", "remember_circle", "resolve_tie", "share_card", "share_record", "start_day_log", "sync_records", "withdraw_sharing"];

function context(): ReturnType<typeof moduleContext> {
  return moduleContext("workspace", {
    keys: createContractDouble(keysContract),
    rules: createContractDouble(rulesContract),
    records: createContractDouble(recordsContract),
    circle: createContractDouble(circleContract),
    runs: createContractDouble(runsContract),
    places: createContractDouble(placesContract),
    settings: createContractDouble(settingsContract),
  });
}

describe("provider", () => {
  it("the provider offers exactly the operations of plans up to 06: capture_specimen, identify_specimen, resolve_tie, confirm_record, browse_flora, manage_records, collaborate_circle, map_records, manage_outing, export_records, share_card, manage_account, delete_account, import_key, download_pack, operate_platform, measure_proof, sync_records, field_readiness, home_model, start_day_log, list_day_logs, read_record, read_species, list_flora_packs, manage_circle, compare_lanes, compare_taxa, reject_record, share_record, withdraw_sharing, list_shared, read_shared_record, remember_circle, list_circles", () => {
    expect(Object.keys(provider(context()).operations).sort()).toEqual(expected);
  });

  it("every operation of the provider returns a Result for the contract's first example", async () => {
    const impl = provider(context());
    for (const name of expected) {
      const example = contract.operations[name as keyof typeof contract.operations].examples[0];
      if (example === undefined) throw new Error(`no example for ${name}`);
      const out = await (impl.operations[name] as (input: unknown) => Promise<unknown>)(structuredClone(example.input));
      expect((out as { status: string }).status, name).toMatch(/^(ok|error|degraded)$/);
    }
  });
});
