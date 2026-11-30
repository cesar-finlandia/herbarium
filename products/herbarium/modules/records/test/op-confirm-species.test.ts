import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { err, makeError, ok } from "@fp/kernel";
import { contract as keysContract } from "../../keys/contract/index.js";
import { contract as placesContract } from "../../places/contract/index.js";
import { addSpecimen } from "../src/op-add-specimen.js";
import { confirmSpecies } from "../src/op-confirm-species.js";
import { createDayLog } from "../src/op-create-day-log.js";
import { saveTraits } from "../src/op-save-traits.js";
import type { In } from "../src/types.js";
import { moduleContext } from "./support/context.js";

const SPECIES: Record<string, { name: string; family: string }> = {
  "taxon-oak": { name: "Quercus robur", family: "Fagaceae" },
  "taxon-pine": { name: "Pinus", family: "Pinaceae" },
};

function doubles(): Record<string, { operations: Record<string, unknown> }> {
  const keys = createContractDouble(keysContract);
  keys.operations.get_species = async (input: { taxonId: string }) => {
    const found = SPECIES[input.taxonId];
    if (found === undefined) {
      return err(
        makeError({
          class: "not_found",
          code: "keys.not_found",
          userMessage: "The taxon does not exist.",
          operatorDetail: "keys.not_found: taxon",
          retryable: false,
        }),
      );
    }
    return ok({
      page: {
        head: {
          id: input.taxonId,
          names: { name: found.name },
          facts: { rank: "species", family: found.family, stats: { photoCount: 0, hasStatus: true } },
        },
        body: { traits: [], similar: [] },
        credits: [],
      },
    });
  };
  const places = createContractDouble(placesContract);
  places.operations.sensitive_policy = async () =>
    ok({ keepCoordinates: true, allowCloud: true, shareCoordinates: true });
  return { keys, places };
}

type Ctx = ReturnType<typeof moduleContext>;

function traits(over: Partial<In<"save_traits">> = {}): In<"save_traits"> {
  return {
    opId: "op-traits",
    specimenId: "id-1",
    traits: [{ trait: "leaf.length", value: "5", unit: "cm" }],
    provenance: {
      via: { lane: "on_device", model: "fern-v1" },
      cost: { costMicros: 5 },
      at: "2026-11-24T09:00:00.000Z",
    },
    ...over,
  };
}

async function awaitingId(ctx: Ctx, tie = false): Promise<string> {
  const log = await createDayLog(ctx, { opId: "op-day", name: "Walk", day: "2026-11-24T09:00:00.000Z" });
  if (log.status !== "ok") throw new Error("expected the day-log to be created");
  const added = await addSpecimen(ctx, { opId: "op-add", dayLogId: log.value.dayLog.id, sensitive: false });
  if (added.status !== "ok") throw new Error("expected the specimen to be added");
  const saved = await saveTraits(ctx, traits({ specimenId: added.value.specimen.id, ...(tie ? { tie: true } : {}) }));
  if (saved.status !== "ok") throw new Error("expected the traits to be saved");
  return added.value.specimen.id;
}

function confirm(over: Partial<In<"confirm_species">> = {}): In<"confirm_species"> {
  return { opId: "op-confirm", specimenId: "id-1", taxonId: "taxon-oak", rank: "species", ...over };
}

describe("confirmSpecies", () => {
  it("a record awaiting confirmation is confirmed with the key's name and family", async () => {
    const ctx = moduleContext("records", doubles());
    const result = await confirmSpecies(ctx, confirm({ specimenId: await awaitingId(ctx) }));
    expect(result.status).toBe("ok");
    if (result.status === "ok") {
      expect(result.value.specimen.status.identity).toEqual({ name: "Quercus robur", rank: "species" });
      expect(result.value.specimen.status.flags.state).toBe("confirmed");
    }
    const rows = await ctx.db.select("confirmation", {});
    if (rows.status !== "ok") throw new Error("expected the confirmations to be readable");
    expect(rows.value[0]).toMatchObject({ taxon_id: "taxon-oak", name: "Quercus robur", family: "Fagaceae" });
  });

  it("a tied record can be confirmed at genus rank", async () => {
    const ctx = moduleContext("records", doubles());
    const result = await confirmSpecies(
      ctx,
      confirm({ specimenId: await awaitingId(ctx, true), taxonId: "taxon-pine", rank: "genus" }),
    );
    expect(result.status).toBe("ok");
    if (result.status === "ok") {
      expect(result.value.specimen.status.identity).toEqual({ name: "Pinus", rank: "genus" });
      expect(result.value.specimen.status.flags.state).toBe("confirmed");
    }
  });

  it("a draft is refused", async () => {
    const ctx = moduleContext("records", doubles());
    const log = await createDayLog(ctx, { opId: "op-day", name: "Walk", day: "2026-11-24T09:00:00.000Z" });
    if (log.status !== "ok") throw new Error("expected the day-log to be created");
    const added = await addSpecimen(ctx, { opId: "op-add", dayLogId: log.value.dayLog.id, sensitive: false });
    if (added.status !== "ok") throw new Error("expected the specimen to be added");
    const result = await confirmSpecies(ctx, confirm({ specimenId: added.value.specimen.id }));
    expect(result.status).toBe("error");
    if (result.status === "error") {
      expect(result.error.code).toBe("records.conflict");
      expect(result.error.operatorDetail).toContain("no traits to confirm");
    }
  });

  it("a confirmed record is refused", async () => {
    const ctx = moduleContext("records", doubles());
    const id = await awaitingId(ctx);
    const first = await confirmSpecies(ctx, confirm({ specimenId: id }));
    if (first.status !== "ok") throw new Error("expected the first confirmation to work");
    const result = await confirmSpecies(ctx, confirm({ opId: "op-again", specimenId: id }));
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("records.conflict");
  });

  it("an unknown taxon is not_found", async () => {
    const ctx = moduleContext("records", doubles());
    const result = await confirmSpecies(
      ctx,
      confirm({ specimenId: await awaitingId(ctx), taxonId: "taxon-missing" }),
    );
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.class).toBe("not_found");
  });

  it("the same operation id returns the same head", async () => {
    const ctx = moduleContext("records", doubles());
    const id = await awaitingId(ctx);
    const first = await confirmSpecies(ctx, confirm({ specimenId: id }));
    const second = await confirmSpecies(ctx, confirm({ specimenId: id }));
    expect(second).toEqual(first);
    const rows = await ctx.db.select("confirmation", {});
    if (rows.status === "ok") expect(rows.value).toHaveLength(1);
  });
});
