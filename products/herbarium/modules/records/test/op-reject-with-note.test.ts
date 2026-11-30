import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { ok } from "@fp/kernel";
import { contract as placesContract } from "../../places/contract/index.js";
import { addSpecimen } from "../src/op-add-specimen.js";
import { createDayLog } from "../src/op-create-day-log.js";
import { rejectWithNote } from "../src/op-reject-with-note.js";
import type { In } from "../src/types.js";
import { moduleContext } from "./support/context.js";

type Ctx = ReturnType<typeof moduleContext>;

function places(): Record<string, { operations: Record<string, unknown> }> {
  const doubles = createContractDouble(placesContract);
  doubles.operations.sensitive_policy = async () =>
    ok({ keepCoordinates: true, allowCloud: true, shareCoordinates: true });
  return { places: doubles };
}

async function specimenId(ctx: Ctx): Promise<string> {
  const log = await createDayLog(ctx, { opId: "op-day", name: "Walk", day: "2026-11-24T09:00:00.000Z" });
  if (log.status !== "ok") throw new Error("expected the day-log to be created");
  const added = await addSpecimen(ctx, { opId: "op-add", dayLogId: log.value.dayLog.id, sensitive: false });
  if (added.status !== "ok") throw new Error("expected the specimen to be added");
  return added.value.specimen.id;
}

function reject(over: Partial<In<"reject_with_note">> = {}): In<"reject_with_note"> {
  return { opId: "op-reject", specimenId: "id-1", note: "Blurry photo.", ...over };
}

describe("rejectWithNote", () => {
  it("a rejected record keeps its note", async () => {
    const ctx = moduleContext("records", places());
    const id = await specimenId(ctx);
    const result = await rejectWithNote(ctx, reject({ specimenId: id, note: "Leaf out of focus." }));
    expect(result.status).toBe("ok");
    if (result.status === "ok") expect(result.value.specimen.status.flags.state).toBe("rejected");
    const rows = await ctx.db.select("specimen", { id });
    if (rows.status !== "ok") throw new Error("expected the specimen to be readable");
    expect(rows.value[0]).toMatchObject({ state: "rejected", reject_note: "Leaf out of focus." });
  });

  it("an empty note is refused", async () => {
    const ctx = moduleContext("records", places());
    const result = await rejectWithNote(ctx, reject({ specimenId: await specimenId(ctx), note: "   " }));
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("records.rejected");
  });

  it("an unknown specimen is not_found", async () => {
    const result = await rejectWithNote(moduleContext("records"), reject({ specimenId: "no-such" }));
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("records.not_found");
  });
});
