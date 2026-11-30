import { describe, expect, it } from "vitest";
import type { ModuleContext } from "@fp/contract";
import { operatorFlags } from "../src/op-operator-flags.js";
import { moduleContext } from "./support/context.js";

async function setFlag(ctx: ModuleContext, flag: string, value: boolean, opId: string): Promise<void> {
  const made = await ctx.db.insert("operator_flag", { flag, value, op_id: opId });
  if (made.status !== "ok") throw new Error("expected an insert");
}

describe("operatorFlags", () => {
  it("no rows give both switches off", async () => {
    expect(await operatorFlags(moduleContext("settings"), {})).toEqual({
      status: "ok",
      value: { pauseCloud: false, degradedBanner: false },
    });
  });

  it("a set pause is reported", async () => {
    const ctx = moduleContext("settings");
    await setFlag(ctx, "pause_cloud", true, "op-1");
    expect(await operatorFlags(ctx, {})).toEqual({
      status: "ok",
      value: { pauseCloud: true, degradedBanner: false },
    });
  });

  it("the banner switch is independent of the pause", async () => {
    const ctx = moduleContext("settings");
    await setFlag(ctx, "pause_cloud", false, "op-1");
    await setFlag(ctx, "degraded_banner", true, "op-2");
    expect(await operatorFlags(ctx, {})).toEqual({
      status: "ok",
      value: { pauseCloud: false, degradedBanner: true },
    });
  });
});
