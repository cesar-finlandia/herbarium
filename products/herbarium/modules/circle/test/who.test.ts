import { describe, expect, it } from "vitest";
import type { ModuleContext } from "@fp/contract";
import { caller, eventOf } from "../src/who.js";
import { moduleContext } from "./support/context.js";

function withPrincipal(ctx: ModuleContext, principalId: string, principalName?: string): ModuleContext {
  return { ...ctx, correlation: { ...ctx.correlation, principalId: principalId as never }, config: principalName === undefined ? {} : { principal_name: principalName } } as unknown as ModuleContext;
}

describe("who", () => {
  it("the principal id is the caller id", () => {
    expect(caller(withPrincipal(moduleContext("circle"), "p-1"))).toEqual({ id: "p-1", name: "p-1" });
  });

  it("the configured principal name is used when present", () => {
    expect(caller(withPrincipal(moduleContext("circle"), "p-1", "Ada"))).toEqual({ id: "p-1", name: "Ada" });
  });

  it("a missing principal gives null", () => {
    expect(caller(moduleContext("circle"))).toBeNull();
  });

  it("an event copies its arguments", () => {
    expect(
      eventOf({
        kind: "comment",
        actor: "Ada",
        at: "2026-11-24T09:00:00.000Z",
        text: "One sentence.",
        specimenId: "id-1",
        id: "id-2",
      }),
    ).toEqual({
      id: "id-2",
      who: { kind: "comment", actor: "Ada", at: "2026-11-24T09:00:00.000Z" },
      what: { text: "One sentence.", specimenId: "id-1" },
    });
  });
});
