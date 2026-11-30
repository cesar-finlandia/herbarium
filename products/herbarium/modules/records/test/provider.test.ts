import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { ok } from "@fp/kernel";
import { contract as placesContract } from "../../places/contract/index.js";
import { contract } from "../contract/index.js";
import { provider } from "../src/provider.js";
import { moduleContext } from "./support/context.js";

const NAMES = [
  "create_day_log",
  "list_day_logs",
  "add_specimen",
  "attach_photo",
  "set_organ_tag",
  "save_traits",
  "confirm_species",
  "reject_with_note",
  "set_outing_sheet",
  "outing_progress",
  "derive_milestones",
  "list_records",
  "record_counts",
  "export_record_pack",
  "export_darwin_core",
  "delete_records",
  "queue_pending_sync",
  "sync_with_store",
  "get_record",
];

function placesDouble(): Record<string, { operations: Record<string, unknown> }> {
  const places = createContractDouble(placesContract);
  places.operations.sensitive_policy = async () =>
    ok({ keepCoordinates: true, allowCloud: true, shareCoordinates: false });
  places.operations.strip_exif_rules = async () =>
    ok({ location: "stripped" as const, fields: ["gps"] });
  return { places };
}

type Handler = (input: never) => Promise<{ status?: unknown }>;

describe("provider", () => {
  it("the provider offers exactly the operations of plans up to 03: create_day_log, list_day_logs, add_specimen, attach_photo, set_organ_tag, save_traits, confirm_species, reject_with_note, set_outing_sheet, outing_progress, derive_milestones, list_records, record_counts, export_record_pack, export_darwin_core, delete_records, queue_pending_sync, sync_with_store, get_record", () => {
    const operations = provider(moduleContext("records")).operations;
    expect(Object.keys(operations).sort()).toEqual([...NAMES].sort());
  });

  it("every operation of the provider returns a Result for the contract's first example", async () => {
    const ctx = moduleContext("records", placesDouble());
    const operations = provider(ctx).operations as Record<string, unknown>;
    for (const name of NAMES) {
      const operation = operations[name] as Handler | undefined;
      if (operation === undefined) throw new Error(`expected the provider to offer ${name}`);
      const examples = contract.operations[name as keyof typeof contract.operations].examples;
      const answer = await operation(examples?.[0]?.input as never);
      expect(answer.status === "ok" || answer.status === "error", name).toBe(true);
    }
  });
});
