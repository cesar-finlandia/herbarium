import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { ok } from "@fp/kernel";
import { contract as placesContract } from "../../places/contract/index.js";
import { addSpecimen } from "../src/op-add-specimen.js";
import { createDayLog } from "../src/op-create-day-log.js";
import { outingProgress } from "../src/op-outing-progress.js";
import { setOutingSheet } from "../src/op-set-outing-sheet.js";
import { moduleContext } from "./support/context.js";

type Ctx = ReturnType<typeof moduleContext>;

function places(): Record<string, { operations: Record<string, unknown> }> {
  const doubles = createContractDouble(placesContract);
  doubles.operations.sensitive_policy = async () =>
    ok({ keepCoordinates: true, allowCloud: true, shareCoordinates: true });
  return { places: doubles };
}

async function dayLogId(ctx: Ctx): Promise<string> {
  const log = await createDayLog(ctx, { opId: `op-day-${Math.random()}`, name: "Walk", day: "2026-11-24T09:00:00.000Z" });
  if (log.status !== "ok") throw new Error("expected the day-log to be created");
  return log.value.dayLog.id;
}

async function specimen(ctx: Ctx, dayLog: string, state: string, name: string, family: string): Promise<void> {
  const added = await addSpecimen(ctx, { opId: `op-add-${Math.random()}`, dayLogId: dayLog, sensitive: false });
  if (added.status !== "ok") throw new Error("expected the specimen to be added");
  const updated = await ctx.db.update("specimen", { id: added.value.specimen.id }, { state, name, family });
  if (updated.status !== "ok") throw new Error("expected the specimen to be updated");
}

async function progress(ctx: Ctx, id: string, targets: string[]): Promise<{ confirmed: number; total: number; open: string[] }> {
  const sheet = await setOutingSheet(ctx, { opId: `op-sheet-${Math.random()}`, dayLogId: id, targets });
  if (sheet.status !== "ok") throw new Error("expected the sheet to be set");
  const result = await outingProgress(ctx, { dayLogId: id });
  if (result.status !== "ok") throw new Error("expected the progress to be computed");
  return result.value;
}

describe("outingProgress", () => {
  it("a species target is met by a confirmed species", async () => {
    const ctx = moduleContext("records", places());
    const id = await dayLogId(ctx);
    await specimen(ctx, id, "confirmed", "Quercus robur", "Fagaceae");
    expect(await progress(ctx, id, ["Quercus robur"])).toEqual({ confirmed: 1, total: 1, open: [] });
  });

  it("a family target is met by any confirmed species of the family", async () => {
    const ctx = moduleContext("records", places());
    const id = await dayLogId(ctx);
    await specimen(ctx, id, "confirmed", "Quercus robur", "Fagaceae");
    expect(await progress(ctx, id, ["fagaceae"])).toEqual({ confirmed: 1, total: 1, open: [] });
  });

  it("an unconfirmed record meets nothing", async () => {
    const ctx = moduleContext("records", places());
    const id = await dayLogId(ctx);
    await specimen(ctx, id, "awaiting", "Quercus robur", "Fagaceae");
    expect(await progress(ctx, id, ["Quercus robur"])).toEqual({ confirmed: 0, total: 1, open: ["Quercus robur"] });
  });

  it("the open list keeps the sheet order", async () => {
    const ctx = moduleContext("records", places());
    const id = await dayLogId(ctx);
    await specimen(ctx, id, "confirmed", "Pinus sylvestris", "Pinaceae");
    expect(await progress(ctx, id, ["Birch", "Pinus", "Oak"])).toEqual({
      confirmed: 1,
      total: 3,
      open: ["Birch", "Oak"],
    });
  });

  it("an empty sheet is 0 of 0", async () => {
    const ctx = moduleContext("records", places());
    const id = await dayLogId(ctx);
    await specimen(ctx, id, "confirmed", "Quercus robur", "Fagaceae");
    expect(await progress(ctx, id, [])).toEqual({ confirmed: 0, total: 0, open: [] });
  });
});
