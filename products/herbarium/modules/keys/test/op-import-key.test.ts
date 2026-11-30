import { describe, expect, it } from "vitest";
import { importKey } from "../src/op-import-key.js";
import type { In } from "../src/types.js";
import { moduleContext } from "./support/context.js";

const TABLE = "Family: Betulaceae\nGenus: Betula\nSpecies: Betula pendula Roth | Silver birch\nleaf.length = 5 cm [morph]\nbark.colour = white [bark]";
const PAGE2 = "Family: Betulaceae\nGenus: Alnus\nSpecies: Alnus glutinosa Gaertn | Alder\nleaf.length = 8 cm [morph]";

function keyInput(over: Partial<In<"import_key">> = {}): In<"import_key"> {
  return { opId: "op-1", title: "Nordic key", region: "Nordics", licence: "CC-BY-4.0", attribution: "By A. Uthor.", content: TABLE, ...over };
}

describe("importKey", () => {
  it("a key table creates a pack with its taxa and rules and returns their counts", async () => {
    const result = await importKey(moduleContext("keys"), keyInput());
    expect(result).toEqual({ status: "ok", value: { packId: expect.any(String), taxa: 3, rules: 2, problems: [] } });
  });

  it("a licence outside the accepted list is refused and nothing is written", async () => {
    const ctx = moduleContext("keys");
    const result = await importKey(ctx, keyInput({ licence: "MIT" }));
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("keys.rejected");
    const packs = await ctx.db.select("key_pack", {});
    if (packs.status === "ok") expect(packs.value).toEqual([]);
  });

  it("the same operation id returns the same answer and writes nothing new", async () => {
    const ctx = moduleContext("keys");
    const first = await importKey(ctx, keyInput());
    const second = await importKey(ctx, keyInput());
    expect(second).toEqual(first);
    const taxa = await ctx.db.select("taxon", {});
    if (taxa.status === "ok") expect(taxa.value).toHaveLength(3);
  });

  it("a second page with the same title and region adds to the same pack", async () => {
    const ctx = moduleContext("keys");
    const first = await importKey(ctx, keyInput());
    const second = await importKey(ctx, keyInput({ opId: "op-2", content: PAGE2 }));
    if (first.status === "ok" && second.status === "ok") {
      expect(second.value.packId).toBe(first.value.packId);
      expect(second.value).toMatchObject({ taxa: 2, rules: 1, problems: [] });
    } else throw new Error("expected both imports to succeed");
  });

  it("a second page with another licence is a conflict", async () => {
    const ctx = moduleContext("keys");
    await importKey(ctx, keyInput());
    const result = await importKey(ctx, keyInput({ opId: "op-2", licence: "CC0-1.0", content: PAGE2 }));
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("keys.conflict");
  });

  it("an open-data photo for an unknown taxon is reported as a problem and not stored", async () => {
    const ctx = moduleContext("keys");
    const content = JSON.stringify({ taxa: [{ family: "Betulaceae", genus: "Betula", species: "Betula pendula" }], photos: [{ taxon: "Quercus robur", url: "https://example.org/q.jpg", width: 10, height: 10, credit: "A. Uthor", licence: "CC-BY-4.0" }] });
    const result = await importKey(ctx, keyInput({ content }));
    if (result.status === "ok") expect(result.value.problems).toEqual(["photo for unknown taxon Quercus robur"]);
    else throw new Error("expected the import to succeed");
    const photos = await ctx.db.select("reference_photo", {});
    if (photos.status === "ok") expect(photos.value).toEqual([]);
  });

  it("a PDF page and a key table of the same species give the same taxon rows", async () => {
    const ctx = moduleContext("keys");
    const first = await importKey(ctx, keyInput({ title: "Pdf pack", content: "Page 3\nBetulaceae|Betula pendula|Roth|Silver birch|leaf.length=5 cm" }));
    const second = await importKey(ctx, keyInput({ opId: "op-2", title: "Table pack", content: TABLE }));
    if (first.status === "ok" && second.status === "ok") {
      const left = await ctx.db.select("taxon", { pack_id: first.value.packId });
      const right = await ctx.db.select("taxon", { pack_id: second.value.packId });
      if (left.status === "ok" && right.status === "ok") {
        const shape = (rows: Record<string, unknown>[]) => rows.map((row) => `${String(row["rank"])}:${String(row["name"])}`).sort();
        expect(shape(left.value)).toEqual(shape(right.value));
      } else throw new Error("expected taxon rows");
    } else throw new Error("expected both imports to succeed");
  });

  it("the pack's bytes and updated_at change after an import", async () => {
    const ctx = moduleContext("keys");
    await importKey(ctx, keyInput());
    const before = await ctx.db.select("key_pack", {});
    const beforeBytes = before.status === "ok" ? Number(before.value[0]?.["bytes"]) : NaN;
    const beforeAt = before.status === "ok" ? String(before.value[0]?.["updated_at"]) : "";
    await importKey(ctx, keyInput({ opId: "op-2", content: PAGE2 }));
    const after = await ctx.db.select("key_pack", {});
    if (after.status === "ok") {
      expect(Number(after.value[0]?.["bytes"])).toBeGreaterThan(beforeBytes);
      expect(String(after.value[0]?.["updated_at"]) >= beforeAt).toBe(true);
    } else throw new Error("expected pack rows");
  });
});
