import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { err, makeError, ok } from "@fp/kernel";
import { contract as settingsContract } from "../../settings/contract/index.js";
import { manageAccount } from "../src/op-manage-account.js";
import { moduleContext } from "./support/context.js";

const view = {
  lanes: { defaultLane: "prefer_on_device", forestMode: true },
  limits: { dailyCloudCap: 5, retentionDays: 30 },
  sensitiveDefault: true,
};

function harness(mode: "ok" | "refused" = "ok"): {
  ctx: ReturnType<typeof moduleContext>;
  seen: unknown[];
} {
  const seen: unknown[] = [];
  const settings = createContractDouble(settingsContract);
  const refused = err(
    makeError({
      class: "validation",
      code: "settings.rejected",
      userMessage: "The cap is above the operator's limit.",
      operatorDetail: "settings.rejected: cap too high",
      retryable: false,
    }),
  );
  settings.operations.set_caps = async (input) => {
    seen.push({ op: "set_caps", input });
    if (mode === "refused") return refused;
    return ok({ settings: view });
  };
  settings.operations.set_settings = async (input) => {
    seen.push({ op: "set_settings", input });
    return ok({ settings: view });
  };
  settings.operations.get_settings = async (input) => {
    seen.push({ op: "get_settings", input });
    return ok({ settings: view });
  };
  return { ctx: moduleContext("workspace", { settings }), seen };
}

describe("manage_account", () => {
  it("a lane and forest mode are saved", async () => {
    const h = harness();
    const out = await manageAccount(h.ctx, {
      opId: "op-1",
      defaultLane: "prefer_on_device",
      forestMode: true,
    });
    expect(out).toEqual({ status: "ok", value: { settings: view } });
    const set = h.seen.find((entry) => (entry as { op: string }).op === "set_settings") as {
      input: { opId: string; defaultLane: string; forestMode: boolean };
    };
    expect(set.input).toMatchObject({
      opId: "op-1:set",
      defaultLane: "prefer_on_device",
      forestMode: true,
    });
  });

  it("a cap is saved inside the operator's limit", async () => {
    const h = harness();
    const out = await manageAccount(h.ctx, { opId: "op-1", dailyCloudCap: 5 });
    expect(out).toEqual({ status: "ok", value: { settings: view } });
    const cap = h.seen.find((entry) => (entry as { op: string }).op === "set_caps") as {
      input: { opId: string; dailyCloudCap: number };
    };
    expect(cap.input).toMatchObject({ opId: "op-1:cap", dailyCloudCap: 5 });
  });

  it("a cap above the limit is refused", async () => {
    const h = harness("refused");
    const out = await manageAccount(h.ctx, { opId: "op-1", dailyCloudCap: 5000 });
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.rejected");
    expect(out.error.operatorDetail).toContain("above the operator's limit");
  });

  it("no field returns the current settings", async () => {
    const h = harness();
    const out = await manageAccount(h.ctx, { opId: "op-1" });
    expect(out).toEqual({ status: "ok", value: { settings: view } });
    expect(h.seen.map((entry) => (entry as { op: string }).op)).toEqual(["get_settings"]);
  });
});
