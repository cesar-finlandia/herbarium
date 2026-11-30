import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { ok } from "@fp/kernel";
import { contract as settingsContract } from "../../settings/contract/index.js";
import { operatePlatform } from "../src/op-operate-platform.js";
import { moduleContext } from "./support/context.js";

function harness(paused: boolean): {
  ctx: ReturnType<typeof moduleContext>;
  seen: unknown[];
} {
  const seen: unknown[] = [];
  let pauseCloud = paused;
  const settings = createContractDouble(settingsContract);
  settings.operations.set_operator_flag = async (input) => {
    seen.push({ op: "set_operator_flag", input });
    pauseCloud = (input as { value: boolean }).value;
    return ok({ flag: "pause_cloud", value: pauseCloud });
  };
  settings.operations.spend_summary = async (input) => {
    seen.push({ op: "spend_summary", input });
    return ok({
      rows: [{ day: "2026-11-24T09:00:00.000Z", account: "a-1", spend: { costMicros: 9, calls: 2 } }],
      todayMicros: 9,
      capMicros: 100,
    });
  };
  settings.operations.operator_flags = async () => ok({ pauseCloud, degradedBanner: false });
  return { ctx: moduleContext("workspace", { settings }), seen };
}

describe("operate_platform", () => {
  it("spend and the paused switch are returned", async () => {
    const h = harness(false);
    const out = await operatePlatform(h.ctx, { opId: "op-1" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.todayMicros).toBe(9);
    expect(out.value.capMicros).toBe(100);
    expect(out.value.paused).toBe(false);
    expect(out.value.rows).toHaveLength(1);
    const spend = h.seen.find((entry) => (entry as { op: string }).op === "spend_summary") as {
      input: { days: number };
    };
    expect(spend.input.days).toBe(7);
  });

  it("setting the pause flag is reflected in the answer", async () => {
    const h = harness(false);
    const out = await operatePlatform(h.ctx, { opId: "op-1", flag: "pause_cloud", value: true });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.paused).toBe(true);
  });

  it("a flag without a value is refused", async () => {
    const h = harness(false);
    const out = await operatePlatform(h.ctx, { opId: "op-1", flag: "pause_cloud" });
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.rejected");
    expect(h.seen).toEqual([]);
  });
});
