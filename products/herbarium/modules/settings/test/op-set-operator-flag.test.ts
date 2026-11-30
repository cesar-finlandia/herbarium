import { describe, expect, it } from "vitest";
import type { ModuleContext } from "@fp/contract";
import { setOperatorFlag } from "../src/op-set-operator-flag.js";
import { moduleContext } from "./support/context.js";

async function rows(ctx: ModuleContext, entity: string, where: Record<string, unknown>): Promise<Record<string, unknown>[]> {
  const found = await ctx.db.select(entity, where);
  if (found.status !== "ok") throw new Error("expected a select");
  return found.value;
}

describe("setOperatorFlag", () => {
  it("a flag is set and read back", async () => {
    const ctx = moduleContext("settings");
    const result = await setOperatorFlag(ctx, { opId: "op-1", flag: "pause_cloud", value: true });
    if (result.status !== "ok") throw new Error("expected a flag");
    expect(result.value).toEqual({ flag: "pause_cloud", value: true });
    expect(await rows(ctx, "operator_flag", { flag: "pause_cloud" })).toMatchObject([{ value: true }].map((row) => expect.objectContaining(row)));
  });

  it("setting it again changes its value", async () => {
    const ctx = moduleContext("settings");
    await setOperatorFlag(ctx, { opId: "op-1", flag: "pause_cloud", value: true });
    const result = await setOperatorFlag(ctx, { opId: "op-2", flag: "pause_cloud", value: false });
    if (result.status !== "ok") throw new Error("expected a flag");
    expect(result.value).toEqual({ flag: "pause_cloud", value: false });
    expect(await rows(ctx, "operator_flag", { flag: "pause_cloud" })).toHaveLength(1);
  });

  it("the same operation id returns the same answer", async () => {
    const ctx = moduleContext("settings");
    const first = await setOperatorFlag(ctx, { opId: "op-1", flag: "pause_cloud", value: true });
    const second = await setOperatorFlag(ctx, { opId: "op-1", flag: "pause_cloud", value: false });
    if (first.status !== "ok" || second.status !== "ok") throw new Error("expected flags");
    expect(second.value).toEqual(first.value);
    expect(await rows(ctx, "operator_flag", {})).toHaveLength(1);
  });
});
