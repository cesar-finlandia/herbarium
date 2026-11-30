import { describe, expect, it } from "vitest";
import type { ModuleContext } from "@fp/contract";
import { listCircles, rememberCircle } from "../src/op-joined-circles.js";
import { moduleContext, withPrincipal } from "./support/context.js";

async function rows(ctx: ModuleContext, entity: string, where: Record<string, unknown>) {
  const found = await ctx.db.select(entity, where);
  if (found.status !== "ok") throw new Error("expected a select");
  return found.value;
}

describe("joinedCircles", () => {
  it("a joined circle is kept once", async () => {
    const ctx = withPrincipal(moduleContext("circle"), "p-ada", { name: "Ada" });
    const first = await rememberCircle(ctx, { opId: "op-1", circle: "c-1", dayLogKey: "d-1", owner: "Bo" });
    const second = await rememberCircle(ctx, { opId: "op-2", circle: "c-1", dayLogKey: "d-1", owner: "Bo" });
    if (first.status !== "ok" || second.status !== "ok") throw new Error("expected remembers");
    expect(first.value).toEqual({ remembered: true });
    expect(second.value).toEqual({ remembered: false });
    expect(await rows(ctx, "joined_circle", { principal_id: "p-ada" })).toHaveLength(1);
  });

  it("each person lists only their own", async () => {
    const ctx = moduleContext("circle");
    const ada = withPrincipal(ctx, "p-ada", { name: "Ada" });
    const bo = withPrincipal(ctx, "p-bo", { name: "Bo" });
    await rememberCircle(ada, { opId: "op-1", circle: "c-1", dayLogKey: "d-1", owner: "Bo" });
    await rememberCircle(ada, { opId: "op-2", circle: "c-2", dayLogKey: "d-9", owner: "Cy" });
    await rememberCircle(bo, { opId: "op-3", circle: "c-3", dayLogKey: "d-5", owner: "Ada" });
    const adas = await listCircles(ada, {});
    const bos = await listCircles(bo, {});
    if (adas.status !== "ok" || bos.status !== "ok") throw new Error("expected lists");
    expect(adas.value).toEqual({
      circles: [
        { circle: "c-1", dayLogKey: "d-1", owner: "Bo" },
        { circle: "c-2", dayLogKey: "d-9", owner: "Cy" },
      ],
    });
    expect(bos.value).toEqual({ circles: [{ circle: "c-3", dayLogKey: "d-5", owner: "Ada" }] });
  });

  it("an anonymous caller remembers nothing", async () => {
    const ctx = moduleContext("circle");
    const remembered = await rememberCircle(ctx, { opId: "op-1", circle: "c-1", dayLogKey: "d-1", owner: "Bo" });
    const listed = await listCircles(ctx, {});
    expect(remembered.status).toBe("error");
    if (remembered.status === "error") expect(remembered.error.code).toBe("circle.rejected");
    expect(listed).toEqual({ status: "ok", value: { circles: [] } });
  });
});
