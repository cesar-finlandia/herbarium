import { describe, expect, it } from "vitest";
import type { ModuleContext } from "@fp/contract";
import { accountOwner, mayAct } from "../src/access.js";
import { suggestionLine } from "../src/who.js";
import { moduleContext, withPrincipal } from "./support/context.js";

async function seed(ctx: ModuleContext, entity: string, row: Record<string, unknown>): Promise<void> {
  const made = await ctx.db.insert(entity, row);
  if (made.status !== "ok") throw new Error("expected an insert");
}

describe("access", () => {
  it("a missing role is not the owner", () => {
    expect(accountOwner(moduleContext("circle"))).toBe(false);
    expect(accountOwner(withPrincipal(moduleContext("circle"), "p-ada", { role: "member" }))).toBe(
      false,
    );
    expect(accountOwner(withPrincipal(moduleContext("circle"), "p-ada", { role: "owner" }))).toBe(
      true,
    );
    expect(accountOwner(withPrincipal(moduleContext("circle"), "p-ada", { role: "admin" }))).toBe(
      true,
    );
  });

  it("a member of the day-log may act on its shared record", async () => {
    const ctx = moduleContext("circle");
    await seed(ctx, "shared_record", { record_key: "r-1", day_log_key: "d-1" });
    await seed(ctx, "circle_member", { day_log_id: "d-1", principal_id: "p-bo", role: "member" });
    expect(await mayAct(withPrincipal(ctx, "p-bo"), "r-1")).toBe(true);
  });

  it("a member of another day-log may not", async () => {
    const ctx = moduleContext("circle");
    await seed(ctx, "shared_record", { record_key: "r-1", day_log_key: "d-1" });
    await seed(ctx, "circle_member", { day_log_id: "d-2", principal_id: "p-bo", role: "member" });
    expect(await mayAct(withPrincipal(ctx, "p-bo"), "r-1")).toBe(false);
  });

  it("nobody but the owner may act on a record that is not shared", async () => {
    const ctx = moduleContext("circle");
    await seed(ctx, "circle_member", { day_log_id: "d-1", principal_id: "p-bo", role: "member" });
    expect(await mayAct(withPrincipal(ctx, "p-bo"), "r-x")).toBe(false);
    expect(await mayAct(moduleContext("circle"), "r-x")).toBe(false);
    expect(await mayAct(withPrincipal(ctx, "p-ada", { role: "owner" }), "r-x")).toBe(true);
  });

  it("a suggestion line names the taxon and its traits in words", () => {
    expect(
      suggestionLine({
        taxon_id: "t-7",
        taxon_name: "Oak",
        traits_json: JSON.stringify([{ trait: "leaf_shape", value: "oval" }]),
      }),
    ).toBe("Suggested Oak: leaf shape oval");
  });

  it("a suggestion without a name keeps the taxon id", () => {
    expect(suggestionLine({ taxon_id: "t-7", traits_json: "[]" })).toBe("Suggested taxon t-7");
    expect(suggestionLine({ taxon_id: "t-7" })).toBe("Suggested taxon t-7");
  });
});
