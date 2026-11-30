import { describe, expect, it } from "vitest";
import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import { runConformance } from "@fp/contract/testkit";
import { contract } from "../contract/index.js";
import { provider } from "../src/provider.js";

const ENTITIES = ["setting", "cap_policy", "retention_policy", "deletion_request", "operator_flag"];

const doubles = {
  runs: { operations: { list_runs: async () => ok({ items: [], nextCursor: "" }) } },
  circle: { operations: { circle_count: async () => ok({ circles: 1 }) } },
};

async function clean(ctx: ModuleContext): Promise<void> {
  for (const entity of ENTITIES) await ctx.db.delete(entity, {});
}

describe("settings conformance", () => {
  it("the settings provider passes its conformance suite", async () => {
    let suiteCtx: ModuleContext | undefined;
    const report = await runConformance(contract, provider, {
      setup: async (_provider, ctx) => {
        suiteCtx = ctx;
        (ctx.correlation as { principalId: string }).principalId = "user-1";
      },
      prepare: async (caseId) => {
        const ctx = suiteCtx;
        if (ctx === undefined) return;
        await clean(ctx);
        delete (ctx.config as Record<string, unknown>)["operator_cap_max"];
        if (caseId === "settings.set_settings#example:default") {
          await ctx.db.insert("setting", { key: "last_op", value: "op-1" });
        }
        if (caseId === "settings.set_caps#error:rejected") {
          (ctx.config as Record<string, unknown>)["operator_cap_max"] = 0;
        }
      },
      dependencies: doubles,
    });
    expect(report.cases.filter((entry) => !entry.ok)).toEqual([]);
  });
});
