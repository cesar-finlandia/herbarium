import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { err, makeError, ok } from "@fp/kernel";
import { contract as keysContract } from "../../keys/contract/index.js";
import { contract as placesContract } from "../../places/contract/index.js";
import { downloadPack } from "../src/op-download-pack.js";
import { moduleContext } from "./support/context.js";

function harness(modes: { plan?: "ok" | "missing"; area?: "ok" | "missing" } = {}): {
  ctx: ReturnType<typeof moduleContext>;
  seen: unknown[];
} {
  const seen: unknown[] = [];
  const keys = createContractDouble(keysContract);
  const places = createContractDouble(placesContract);
  keys.operations.pack_download_plan = async (input) => {
    seen.push({ op: "plan", input });
    if (modes.plan === "missing") {
      return err(
        makeError({
          class: "not_found",
          code: "keys.not_found",
          userMessage: "The record does not exist for this account.",
          operatorDetail: "keys.not_found: no pack",
          retryable: false,
        }),
      );
    }
    return ok({ packId: "pack-1", files: 4, bytes: 100, photos: 9 });
  };
  places.operations.area_pack_plan = async (input) => {
    seen.push({ op: "area", input });
    if (modes.area === "missing") {
      return err(
        makeError({
          class: "not_found",
          code: "places.not_found",
          userMessage: "The record does not exist for this account.",
          operatorDetail: "places.not_found: no pins",
          retryable: false,
        }),
      );
    }
    return ok({ tiles: 6, bytes: 50 });
  };
  return { ctx: moduleContext("workspace", { keys, places }), seen };
}

describe("download_pack", () => {
  it("a pack plan is returned", async () => {
    const h = harness();
    const out = await downloadPack(h.ctx, { opId: "op-1", packId: "pack-1" });
    expect(out).toEqual({ status: "ok", value: { files: 4, bytes: 100, tiles: 0 } });
  });

  it("an outing area adds its tiles and bytes", async () => {
    const h = harness();
    const out = await downloadPack(h.ctx, { opId: "op-1", packId: "pack-1", dayLogId: "dl-1" });
    expect(out).toEqual({ status: "ok", value: { files: 4, bytes: 150, tiles: 6 } });
  });

  it("a day-log with no pins adds nothing", async () => {
    const h = harness({ area: "missing" });
    const out = await downloadPack(h.ctx, { opId: "op-1", packId: "pack-1", dayLogId: "dl-9" });
    expect(out).toEqual({ status: "ok", value: { files: 4, bytes: 100, tiles: 0 } });
  });

  it("an unknown pack is not_found", async () => {
    const h = harness({ plan: "missing" });
    const out = await downloadPack(h.ctx, { opId: "op-1", packId: "pack-9" });
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.not_found");
  });
});
