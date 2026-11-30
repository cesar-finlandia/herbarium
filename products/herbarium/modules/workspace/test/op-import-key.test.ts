import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { err, makeError, ok } from "@fp/kernel";
import { contract as keysContract } from "../../keys/contract/index.js";
import { importKey } from "../src/op-import-key.js";
import { moduleContext } from "./support/context.js";

function harness(mode: "ok" | "refused" = "ok"): {
  ctx: ReturnType<typeof moduleContext>;
  seen: unknown[];
} {
  const seen: unknown[] = [];
  const keys = createContractDouble(keysContract);
  keys.operations.import_key = async (input) => {
    seen.push(input);
    if (mode === "refused") {
      return err(
        makeError({
          class: "validation",
          code: "keys.rejected",
          userMessage: "The licence is not accepted.",
          operatorDetail: "keys.rejected: unknown licence",
          retryable: false,
        }),
      );
    }
    return ok({ packId: "pack-1", taxa: 12, rules: 40, problems: ["row 3: unknown trait"] });
  };
  return { ctx: moduleContext("workspace", { keys }), seen };
}

const base = {
  opId: "op-1",
  title: "Flora",
  region: "North",
  licence: "CC-BY",
  attribution: "A key author.",
  content: "1a. Leaves lobed ...",
};

describe("import_key", () => {
  it("a key page is imported and the pack id returned", async () => {
    const h = harness();
    const out = await importKey(h.ctx, base);
    expect(out).toEqual({
      status: "ok",
      value: { packId: "pack-1", taxa: 12, problems: ["row 3: unknown trait"] },
    });
  });

  it("a refused licence is returned as rejected", async () => {
    const h = harness("refused");
    const out = await importKey(h.ctx, base);
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.rejected");
  });
});
