import { describe, expect, it } from "vitest";
import { err, makeError } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import { suggestSpecies } from "../src/op-suggest-species.js";
import { moduleContext, withPrincipal } from "./support/context.js";

async function rows(ctx: ModuleContext, entity: string, where: Record<string, unknown>): Promise<Record<string, unknown>[]> {
  const found = await ctx.db.select(entity, where);
  if (found.status !== "ok") throw new Error("expected a select");
  return found.value;
}

async function seed(ctx: ModuleContext, entity: string, row: Record<string, unknown>): Promise<void> {
  const made = await ctx.db.insert(entity, row);
  if (made.status !== "ok") throw new Error("expected an insert");
}

const TRAITS = [{ trait: "leaf", value: "oval", unit: "" }];

describe("suggestSpecies", () => {
  it("a suggestion is stored with its supporting traits", async () => {
    const ctx = withPrincipal(moduleContext("circle"), "p-ada", { name: "Ada", role: "owner" });
    const result = await suggestSpecies(ctx, { opId: "op-1", specimenId: "s-1", taxonId: "t-7", traits: TRAITS });
    if (result.status !== "ok") throw new Error("expected a suggestion");
    expect((await rows(ctx, "suggestion", { id: result.value.event.id }))[0]).toMatchObject({ specimen_id: "s-1", taxon_id: "t-7", traits_json: JSON.stringify(TRAITS), author_id: "p-ada" });
  });

  it("the event text names the taxon id", async () => {
    const ctx = withPrincipal(moduleContext("circle"), "p-ada", { name: "Ada", role: "owner" });
    const result = await suggestSpecies(ctx, { opId: "op-1", specimenId: "s-1", taxonId: "t-7", traits: TRAITS });
    if (result.status !== "ok") throw new Error("expected a suggestion");
    expect(result.value.event.what).toEqual({ text: "Suggested taxon t-7: leaf oval", specimenId: "s-1" });
    expect(result.value.event.who.kind).toBe("suggestion");
  });

  it("a member of the shared day-log may suggest", async () => {
    const ctx = moduleContext("circle");
    await seed(ctx, "shared_record", { record_key: "s-1", day_log_key: "d-1" });
    await seed(ctx, "circle_member", { day_log_id: "d-1", principal_id: "p-bo", role: "member" });
    const result = await suggestSpecies(withPrincipal(ctx, "p-bo"), { opId: "op-1", specimenId: "s-1", taxonId: "t-7", traits: TRAITS });
    expect(result.status).toBe("ok");
  });

  it("a person outside the circle is refused", async () => {
    const result = await suggestSpecies(withPrincipal(moduleContext("circle"), "p-noone"), { opId: "op-1", specimenId: "s-1", taxonId: "t-7", traits: TRAITS });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("circle.rejected");
  });

  it("the same operation id returns the same event", async () => {
    const ctx = withPrincipal(moduleContext("circle"), "p-ada", { role: "owner" });
    const first = await suggestSpecies(ctx, { opId: "op-1", specimenId: "s-1", taxonId: "t-7", traits: TRAITS });
    const second = await suggestSpecies(ctx, { opId: "op-1", specimenId: "s-1", taxonId: "t-9", traits: [] });
    if (first.status !== "ok" || second.status !== "ok") throw new Error("expected suggestions");
    expect(second.value).toEqual(first.value);
    expect(await rows(ctx, "suggestion", {})).toHaveLength(1);
  });

  it("an anonymous caller is refused", async () => {
    const result = await suggestSpecies(moduleContext("circle"), { opId: "op-1", specimenId: "s-1", taxonId: "t-7", traits: TRAITS });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("circle.rejected");
  });

  it("stores the chosen taxon name through a strict-column double (E2E-43 F-43-68)", async () => {
    // Regression for the E2E suggest failure: the server `suggestion` table
    // carried no `taxon_name` column, so the insert threw
    // `circle.db: insert suggestion failed` on real SQL (the plain in-memory
    // double accepts any column and hid the defect). The strict double below
    // mimics the SQL layer: only the columns the server table carries may be
    // written, so removing one of them turns this test red again.
    const ctx = withPrincipal(moduleContext("circle"), "p-ada", { name: "Ada", role: "owner" });
    const inner = ctx.db;
    const known = new Set([
      "specimen_id",
      "taxon_id",
      "taxon_name",
      "traits_json",
      "author_id",
      "author_name",
      "occurred_at",
      "op_id",
    ]);
    const strictDb = {
      ...inner,
      insert: (async (entity: string, row: Record<string, unknown>) => {
        if (entity === "suggestion") {
          const unknown = Object.keys(row).filter((key) => !known.has(key));
          if (unknown.length > 0) {
            return err(
              makeError({
                class: "upstream_unavailable",
                code: "db.unknown_column",
                userMessage: `column "${unknown[0]}" does not exist`,
                operatorDetail: "db.unknown_column",
                retryable: false,
              }),
            );
          }
        }
        return (inner.insert as (entity: string, row: Record<string, unknown>) => unknown)(entity, row);
      }) as typeof inner.insert,
    };
    const strict = { ...ctx, db: strictDb } as ModuleContext;
    const result = await suggestSpecies(strict, {
      opId: "op-68",
      specimenId: "s-1",
      taxonId: "t-acris",
      taxonName: "Ranunculus acris",
      traits: TRAITS,
    });
    if (result.status !== "ok") throw new Error("expected a suggestion");
    expect(result.value.event.what.text).toContain("Suggested Ranunculus acris");
    expect((await rows(strict, "suggestion", { id: result.value.event.id }))[0]).toMatchObject({
      taxon_name: "Ranunculus acris",
    });
  });
});
