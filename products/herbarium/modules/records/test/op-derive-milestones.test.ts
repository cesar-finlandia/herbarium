import { describe, expect, it } from "vitest";
import { createDayLog } from "../src/op-create-day-log.js";
import { deriveMilestones } from "../src/op-derive-milestones.js";
import { setOutingSheet } from "../src/op-set-outing-sheet.js";
import { moduleContext } from "./support/context.js";

type Ctx = ReturnType<typeof moduleContext>;

let seq = 0;

async function dayLogId(ctx: Ctx): Promise<string> {
  seq += 1;
  const log = await createDayLog(ctx, { opId: `op-day-${seq}`, name: "Walk", day: "2026-11-24T09:00:00.000Z" });
  if (log.status !== "ok") throw new Error("expected the day-log to be created");
  return log.value.dayLog.id;
}

async function putSpecimen(ctx: Ctx, dayLog: string, over: Record<string, unknown> = {}): Promise<string> {
  seq += 1;
  const made = await ctx.db.insert("specimen", {
    day_log_id: dayLog,
    created_at: "2026-11-24T09:00:00.000Z",
    photo_count: 0,
    state: "awaiting",
    sensitive: false,
    cloud_allowed: true,
    lane: "",
    name: "",
    rank: "",
    taxon_id: "",
    family: "",
    tie_resolved: false,
    tie_lane: "",
    reject_note: "",
    revision: 1,
    last_save_op: "",
    op_id: `op-specimen-${seq}`,
    ...over,
  });
  if (made.status !== "ok") throw new Error("expected the specimen to be stored");
  return made.value.id;
}

async function putConfirmation(ctx: Ctx, specimen: string, over: Record<string, unknown> = {}): Promise<void> {
  seq += 1;
  const made = await ctx.db.insert("confirmation", {
    specimen_id: specimen,
    taxon_id: "taxon-1",
    rank: "species",
    name: "Quercus robur",
    family: "Fagaceae",
    at: "2026-11-24T10:00:00.000Z",
    op_id: `op-confirm-${seq}`,
    ...over,
  });
  if (made.status !== "ok") throw new Error("expected the confirmation to be stored");
}

describe("deriveMilestones", () => {
  it("no records give no milestones", async () => {
    const result = await deriveMilestones(moduleContext("records"), {});
    expect(result).toEqual({ status: "ok", value: { milestones: [] } });
  });

  it("the first record is a milestone with its creation time", async () => {
    const ctx = moduleContext("records");
    const id = await dayLogId(ctx);
    await putSpecimen(ctx, id, { created_at: "2026-11-20T09:00:00.000Z" });
    await putSpecimen(ctx, id, { created_at: "2026-11-21T09:00:00.000Z" });
    const result = await deriveMilestones(ctx, {});
    expect(result).toEqual({
      status: "ok",
      value: {
        milestones: [{ kind: "first_record", at: "2026-11-20T09:00:00.000Z", text: "Your first record" }],
      },
    });
  });

  it("a tie resolved on the device is a milestone", async () => {
    const ctx = moduleContext("records");
    const id = await dayLogId(ctx);
    const tied = await putSpecimen(ctx, id, {
      created_at: "2026-11-20T09:00:00.000Z",
      tie_resolved: true,
      tie_lane: "on_device",
    });
    await putConfirmation(ctx, tied, { at: "2026-11-20T11:00:00.000Z" });
    const result = await deriveMilestones(ctx, {});
    expect(result).toEqual({
      status: "ok",
      value: {
        milestones: [
          { kind: "first_record", at: "2026-11-20T09:00:00.000Z", text: "Your first record" },
          {
            kind: "first_tie_resolved_offline",
            at: "2026-11-20T11:00:00.000Z",
            text: "Your first tie resolved on the device",
          },
        ],
      },
    });
  });

  it("a family target met by a confirmation is a milestone", async () => {
    const ctx = moduleContext("records");
    const id = await dayLogId(ctx);
    const sheet = await setOutingSheet(ctx, { opId: "op-sheet", dayLogId: id, targets: ["Fagaceae"] });
    if (sheet.status !== "ok") throw new Error("expected the sheet to be set");
    const specimen = await putSpecimen(ctx, id, {
      created_at: "2026-11-20T09:00:00.000Z",
      state: "confirmed",
      name: "Quercus robur",
      family: "Fagaceae",
    });
    await putConfirmation(ctx, specimen, { at: "2026-11-20T11:00:00.000Z" });
    const result = await deriveMilestones(ctx, {});
    expect(result).toEqual({
      status: "ok",
      value: {
        milestones: [
          { kind: "first_record", at: "2026-11-20T09:00:00.000Z", text: "Your first record" },
          {
            kind: "family_target_met",
            at: "2026-11-20T11:00:00.000Z",
            text: "Target family met: Fagaceae",
          },
        ],
      },
    });
  });

  it("ten distinct species in one day-log give one milestone", async () => {
    const ctx = moduleContext("records");
    const id = await dayLogId(ctx);
    for (let n = 1; n <= 10; n += 1) {
      const name = `Species ${n}`;
      const at = `2026-11-20T${String(10 + n).padStart(2, "0")}:00:00.000Z`;
      const specimen = await putSpecimen(ctx, id, {
        created_at: "2026-11-01T09:00:00.000Z",
        state: "confirmed",
        name,
        family: "Family",
      });
      await putConfirmation(ctx, specimen, { at, name });
    }
    const result = await deriveMilestones(ctx, { dayLogId: id });
    expect(result).toEqual({
      status: "ok",
      value: {
        milestones: [
          { kind: "first_record", at: "2026-11-01T09:00:00.000Z", text: "Your first record" },
          { kind: "ten_species_in_a_day", at: "2026-11-20T20:00:00.000Z", text: "Ten species in one day" },
        ],
      },
    });
  });

  it("milestones are sorted by time", async () => {
    const ctx = moduleContext("records");
    const id = await dayLogId(ctx);
    const sheet = await setOutingSheet(ctx, { opId: "op-sheet", dayLogId: id, targets: ["Fagaceae"] });
    if (sheet.status !== "ok") throw new Error("expected the sheet to be set");
    const specimen = await putSpecimen(ctx, id, {
      created_at: "2026-11-20T09:00:00.000Z",
      state: "confirmed",
      name: "Quercus robur",
      family: "Fagaceae",
    });
    await putConfirmation(ctx, specimen, { at: "2026-11-20T11:00:00.000Z" });
    const result = await deriveMilestones(ctx, {});
    if (result.status !== "ok") throw new Error("expected the milestones to be derived");
    const times = result.value.milestones.map((milestone) => milestone.at);
    expect(times).toEqual([...times].sort());
    expect(result.value.milestones[0]).toMatchObject({ kind: "first_record" });
  });
});
