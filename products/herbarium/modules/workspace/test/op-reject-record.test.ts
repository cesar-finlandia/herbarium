import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { err, makeError, ok } from "@fp/kernel";
import { contract as recordsContract } from "../../records/contract/index.js";
import { rejectRecord } from "../src/op-reject-record.js";
import { moduleContext } from "./support/context.js";

const example = recordsContract.operations.reject_with_note.examples[0];
if (example === undefined) throw new Error("no example for records.reject_with_note");

function harness(mode: "ok" | "missing" = "ok"): ReturnType<typeof moduleContext> {
  const records = createContractDouble(recordsContract);
  records.operations.reject_with_note = async () => {
    if (mode === "missing") {
      return err(
        makeError({
          class: "not_found",
          code: "records.not_found",
          userMessage: "Missing.",
          operatorDetail: "records.not_found: no record",
          retryable: false,
        }),
      );
    }
    return ok(structuredClone(example.output));
  };
  return moduleContext("workspace", { records });
}

describe("reject_record", () => {
  it("a rejection with a note is stored and returns the record", async () => {
    const out = await rejectRecord(harness(), structuredClone(example.input));
    expect(out).toEqual({ status: "ok", value: structuredClone(example.output) });
  });

  it("an unknown record is not_found", async () => {
    const out = await rejectRecord(harness("missing"), structuredClone(example.input));
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.not_found");
  });
});
