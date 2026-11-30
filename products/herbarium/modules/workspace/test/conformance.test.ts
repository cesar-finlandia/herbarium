import { describe, expect, it } from "vitest";
import type { ProviderImpl } from "@fp/contract";
import type { ContractDouble } from "@fp/contract/testkit";
import { createContractDouble, runConformance } from "@fp/contract/testkit";
import { ok } from "@fp/kernel";
import { contract } from "../contract/index.js";
import { contract as circleContract } from "../../circle/contract/index.js";
import { contract as keysContract } from "../../keys/contract/index.js";
import { contract as placesContract } from "../../places/contract/index.js";
import { contract as recordsContract } from "../../records/contract/index.js";
import { contract as rulesContract } from "../../rules/contract/index.js";
import { contract as runsContract } from "../../runs/contract/index.js";
import { contract as settingsContract } from "../../settings/contract/index.js";
import { provider } from "../src/provider.js";

type Deps = Record<string, ContractDouble>;

function makeDeps(): Deps {
  return {
    keys: createContractDouble(keysContract),
    rules: createContractDouble(rulesContract),
    records: createContractDouble(recordsContract),
    circle: createContractDouble(circleContract),
    runs: createContractDouble(runsContract),
    places: createContractDouble(placesContract),
    settings: createContractDouble(settingsContract),
  };
}

// Each entry fails the downstream call the handler reaches first for that
// error case, with an error the downstream contract declares. A skipped
// error case has no honest failure: the dependency contract declares no
// matching error for the call the handler makes.
const FAILS: Record<string, [string, string, string]> = {
  "workspace.capture_specimen#error:rejected": ["records", "attach_photo", "rejected"],
  "workspace.capture_specimen#error:not_found": ["records", "add_specimen", "not_found"],
  "workspace.identify_specimen#error:rejected": ["runs", "start_run", "rejected"],
  "workspace.identify_specimen#error:not_found": ["records", "get_record", "not_found"],
  "workspace.identify_specimen#error:conflict": ["runs", "start_run", "conflict"],
  "workspace.resolve_tie#error:rejected": ["runs", "start_run", "rejected"],
  "workspace.resolve_tie#error:not_found": ["records", "get_record", "not_found"],
  "workspace.resolve_tie#error:conflict": ["runs", "start_run", "conflict"],
  "workspace.confirm_record#error:not_found": ["records", "get_record", "not_found"],
  "workspace.confirm_record#error:conflict": ["records", "confirm_species", "conflict"],
  "workspace.confirm_record#error:rejected": ["places", "place_specimen", "rejected"],
  "workspace.collaborate_circle#error:rejected": ["circle", "post_comment", "rejected"],
  "workspace.collaborate_circle#error:conflict": ["circle", "validate_record", "conflict"],
  "workspace.manage_outing#error:not_found": ["records", "set_outing_sheet", "not_found"],
  "workspace.export_records#error:not_found": ["records", "export_record_pack", "not_found"],
  "workspace.share_card#error:not_found": ["records", "get_record", "not_found"],
  "workspace.manage_account#error:rejected": ["settings", "set_caps", "rejected"],
  "workspace.delete_account#error:rejected": ["settings", "request_deletion", "rejected"],
  "workspace.import_key#error:rejected": ["keys", "import_key", "rejected"],
  "workspace.import_key#error:conflict": ["keys", "import_key", "conflict"],
  "workspace.download_pack#error:not_found": ["keys", "pack_download_plan", "not_found"],
  "workspace.read_record#error:not_found": ["records", "get_record", "not_found"],
  "workspace.read_species#error:not_found": ["keys", "get_species", "not_found"],
  "workspace.manage_circle#error:rejected": ["circle", "invite_member", "rejected"],
  "workspace.manage_circle#error:conflict": ["circle", "invite_member", "conflict"],
  // Workspace 2.4.1 (CCR-033): the not_found errorExample uses action remove,
  // whose path fails remove_member (still declares not_found) and maps to
  // workspace not_found (E2E-43 F-43-41).
  "workspace.manage_circle#error:not_found": ["circle", "remove_member", "not_found"],
  "workspace.compare_taxa#error:not_found": ["rules", "compose_plate", "not_found"],
  "workspace.sync_records#error:store_unavailable": ["records", "sync_with_store", "store_unavailable"],
  "workspace.delete_account#error:store_unavailable": ["records", "delete_records", "store_unavailable"],
  "workspace.reject_record#error:not_found": ["records", "reject_with_note", "not_found"],
  "workspace.share_record#error:rejected": ["circle", "publish_record", "rejected"],
  "workspace.share_record#error:not_found": ["records", "get_record", "not_found"],
  "workspace.share_record#error:store_unavailable": ["circle", "publish_record", "store_unavailable"],
  "workspace.withdraw_sharing#error:rejected": ["circle", "withdraw_shared", "rejected"],
  "workspace.withdraw_sharing#error:store_unavailable": ["circle", "withdraw_shared", "store_unavailable"],
  "workspace.read_shared_record#error:not_found": ["circle", "read_shared", "not_found"],
  "workspace.remember_circle#error:rejected": ["circle", "remember_circle", "rejected"],
};

const AT = "2026-11-24T09:00:00.000Z";

function seedShareable(dependencies: Record<string, ProviderImpl>): void {
  (dependencies.records as ContractDouble).operations.get_record = async () =>
    ok({
      detail: {
        head: {
          id: "id-1",
          ref: { dayLogId: "id-1", createdAt: AT, photoCount: 1 },
          status: {
            identity: { name: "label", rank: "species" },
            flags: { state: "draft", lane: "on_device", sensitive: false },
          },
        },
        body: {
          photos: [],
          traits: [{ trait: "label", value: "label", unit: "label" }],
          lineage: [],
        },
      },
      events: [],
      keys: { record: "key-2", dayLog: "key-1" },
    });
  seedKnownDayLog(dependencies);
}

function seedKnownDayLog(dependencies: Record<string, ProviderImpl>): void {
  (dependencies.records as ContractDouble).operations.list_day_logs = async () =>
    ok({
      items: [{ id: "id-1", label: { name: "label" }, when: { day: AT, specimenCount: 1 } }],
      nextCursor: "",
      keys: [{ dayLogId: "id-1", key: "key-1" }],
    });
}

function seedNoDayLogs(dependencies: Record<string, ProviderImpl>): void {
  (dependencies.records as ContractDouble).operations.list_day_logs = async () =>
    ok({ items: [], nextCursor: "" });
}

function seedTied(dependencies: Record<string, ProviderImpl>): void {
  const tied = {
    head: {
      id: "id-1",
      ref: { dayLogId: "id-1", createdAt: "2026-11-24T09:00:00.000Z", photoCount: 1 },
      status: {
        identity: { name: "Oak", rank: "species" },
        flags: { state: "tied", lane: "on_device", sensitive: false },
      },
    },
    body: {
      photos: [{ id: "p-1", ref: "photo-1", meta: { organ: "leaf", size: { width: 1, height: 1 } } }],
      traits: [{ trait: "leaf", value: "oval" }],
      lineage: ["Oak"],
    },
  };
  (dependencies.records as ContractDouble).operations.get_record = async () =>
    ok({ detail: tied, events: [] });
}

async function prepare(caseId: string, dependencies: Record<string, ProviderImpl>): Promise<void> {
  dependencies.keys = createContractDouble(keysContract);
  dependencies.rules = createContractDouble(rulesContract);
  dependencies.records = createContractDouble(recordsContract);
  dependencies.circle = createContractDouble(circleContract);
  dependencies.runs = createContractDouble(runsContract);
  dependencies.places = createContractDouble(placesContract);
  dependencies.settings = createContractDouble(settingsContract);
  if (caseId === "workspace.resolve_tie#example:default") {
    seedTied(dependencies);
    const candidates = [{ names: { taxonId: "t-1", name: "Oak" } }];
    (dependencies.rules as ContractDouble).operations.admit_rank = async () =>
      ok({ tie: false, rank: "species", taxonId: "t-1", candidates });
    return;
  }
  if (caseId === "workspace.resolve_tie#error:conflict") seedTied(dependencies);
  if (caseId === "workspace.share_record#example:default") {
    seedShareable(dependencies);
    return;
  }
  if (caseId === "workspace.share_record#error:not_found") seedKnownDayLog(dependencies);
  else if (caseId.startsWith("workspace.share_record#error:")) seedShareable(dependencies);
  if (caseId === "workspace.withdraw_sharing#error:not_found") {
    seedNoDayLogs(dependencies);
    return;
  }
  if (caseId.startsWith("workspace.withdraw_sharing#")) seedKnownDayLog(dependencies);
  const entry = FAILS[caseId];
  if (entry === undefined) return;
  (dependencies[entry[0]] as ContractDouble).configure({ fail: { [entry[1]]: entry[2] } });
}

describe("workspace conformance", () => {
  it("the workspace provider passes its conformance suite", async () => {
    const report = await runConformance(contract, provider, {
      setup: async (_provider, ctx) => {
        (ctx.correlation as { principalId: string }).principalId = "user-1";
      },
      prepare,
      dependencies: makeDeps(),
    });
    expect(report.cases.filter((entry) => !entry.ok)).toEqual([]);
  });
});
