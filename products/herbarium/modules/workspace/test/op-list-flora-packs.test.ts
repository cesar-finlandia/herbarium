import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { ok } from "@fp/kernel";
import { contract as keysContract } from "../../keys/contract/index.js";
import { listFloraPacks } from "../src/op-list-flora-packs.js";
import { moduleContext } from "./support/context.js";

const AT = "2026-11-24T09:00:00.000Z";

function pack(id: string, title: string): unknown {
  return {
    id,
    about: { title, region: "Meadow", credit: { licence: "CC0", attribution: "One sentence." } },
    files: { sizeBytes: 10, photos: 2, updatedAt: AT },
  };
}

function harness(items: unknown[]): ReturnType<typeof moduleContext> {
  const keys = createContractDouble(keysContract);
  keys.operations.list_packs = async () => ok({ items, nextCursor: "" });
  return moduleContext("workspace", { keys });
}

describe("list_flora_packs", () => {
  it("the packs are listed", async () => {
    const out = await listFloraPacks(harness([pack("p-1", "Meadow"), pack("p-2", "Forest")]), {});
    expect(out).toEqual({
      status: "ok",
      value: { packs: [pack("p-1", "Meadow"), pack("p-2", "Forest")] },
    });
  });

  it("an account with no pack gets an empty list", async () => {
    const out = await listFloraPacks(harness([]), {});
    expect(out).toEqual({ status: "ok", value: { packs: [] } });
  });
});
