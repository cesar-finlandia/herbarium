import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { err, makeError, ok } from "@fp/kernel";
import { contract as keysContract } from "../../keys/contract/index.js";
import { browseFlora } from "../src/op-browse-flora.js";
import { moduleContext } from "./support/context.js";

const taxon = { id: "tx-1", names: { name: "Oak", authority: "Auth" }, facts: { rank: "species" as const, family: "Fagaceae", stats: { photoCount: 1, hasStatus: true } } };

function harness(mode: "search" | "browse" | "error"): { ctx: ReturnType<typeof moduleContext>; seen: unknown[] } {
  const seen: unknown[] = [];
  const keys = createContractDouble(keysContract);
  keys.operations.search_taxa = async (input) => {
    seen.push(input);
    if (mode === "error") return err(makeError({ class: "not_found", code: "keys.not_found", userMessage: "Missing.", operatorDetail: "keys.not_found: no pack", retryable: false }));
    return ok({ items: [taxon], nextCursor: "cursor-1" });
  };
  keys.operations.browse_tree = async (input) => {
    seen.push(input);
    return ok({ items: [taxon], nextCursor: "cursor-1" });
  };
  return { ctx: moduleContext("workspace", { keys }), seen };
}

describe("browse_flora", () => {
  it("a query searches the key", async () => {
    const h = harness("search");
    const out = await browseFlora(h.ctx, { query: "oak", packId: "p-1" });
    expect(out).toEqual({ status: "ok", value: { taxa: [taxon] } });
    expect((h.seen[0] as { query: string }).query).toBe("oak");
  });

  it("no query walks the tree from the families", async () => {
    const h = harness("browse");
    const out = await browseFlora(h.ctx, {});
    expect(out).toEqual({ status: "ok", value: { taxa: [taxon] } });
    expect(h.seen.length).toBe(1);
  });

  it("a parent walks its children", async () => {
    const h = harness("browse");
    const out = await browseFlora(h.ctx, { parentId: "tx-f" });
    expect(out).toEqual({ status: "ok", value: { taxa: [taxon] } });
    expect((h.seen[0] as { parentId: string }).parentId).toBe("tx-f");
  });

  it("a keys error is returned unchanged", async () => {
    const h = harness("error");
    const out = await browseFlora(h.ctx, { query: "oak" });
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.not_found");
  });
});
