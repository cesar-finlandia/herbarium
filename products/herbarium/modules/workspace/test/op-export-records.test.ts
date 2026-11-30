import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { err, makeError, ok } from "@fp/kernel";
import { contract as recordsContract } from "../../records/contract/index.js";
import { exportRecords } from "../src/op-export-records.js";
import { moduleContext } from "./support/context.js";

function harness(mode: "ok" | "missing" = "ok"): {
  ctx: ReturnType<typeof moduleContext>;
  seen: unknown[];
} {
  const seen: unknown[] = [];
  const records = createContractDouble(recordsContract);
  const absent = err(
    makeError({
      class: "not_found",
      code: "records.not_found",
      userMessage: "The record does not exist for this account.",
      operatorDetail: "records.not_found: no day-log",
      retryable: false,
    }),
  );
  records.operations.export_record_pack = async (input) => {
    seen.push({ op: "pack", input });
    if (mode === "missing") return absent;
    return ok({ fileRef: "art-1", bytes: 12 });
  };
  records.operations.export_darwin_core = async (input) => {
    seen.push({ op: "darwin", input });
    if (mode === "missing") return absent;
    return ok({ fileRef: "art-2", bytes: 9, emptyFields: ["locality"] });
  };
  return { ctx: moduleContext("workspace", { records }), seen };
}

const base = { opId: "op-1", dayLogId: "dl-1", keepCoordinates: true };

describe("export_records", () => {
  it("a pack export returns a file and no empty fields", async () => {
    const h = harness();
    const out = await exportRecords(h.ctx, { ...base, format: "pack" });
    expect(out).toEqual({
      status: "ok",
      value: { fileRef: "art-1", bytes: 12, emptyFields: [] },
    });
  });

  it("a Darwin Core export returns the empty fields", async () => {
    const h = harness();
    const out = await exportRecords(h.ctx, { ...base, format: "darwin_core" });
    expect(out).toEqual({
      status: "ok",
      value: { fileRef: "art-2", bytes: 9, emptyFields: ["locality"] },
    });
  });

  it("keepCoordinates is passed through", async () => {
    const h = harness();
    await exportRecords(h.ctx, { ...base, format: "darwin_core", keepCoordinates: false });
    expect((h.seen[0] as { input: { keepCoordinates: boolean } }).input.keepCoordinates).toBe(false);
  });

  it("an unknown day-log is not_found", async () => {
    const h = harness("missing");
    const out = await exportRecords(h.ctx, { ...base, format: "pack" });
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.not_found");
  });
});
