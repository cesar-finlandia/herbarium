import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { err, makeError, ok } from "@fp/kernel";
import { contract as circleContract } from "../../circle/contract/index.js";
import { contract as recordsContract } from "../../records/contract/index.js";
import { contract as settingsContract } from "../../settings/contract/index.js";
import { deleteAccount } from "../src/op-delete-account.js";
import { moduleContext } from "./support/context.js";

const grant = { requestId: "req-1", purgeAfter: "2026-12-24T09:00:00.000Z" };

function harness(mode: "ok" | "refused" | "purge-fails" | "cloud-kept" | "withdraw-fails" = "ok"): {
  ctx: ReturnType<typeof moduleContext>;
  seen: unknown[];
} {
  const seen: unknown[] = [];
  const circle = createContractDouble(circleContract);
  circle.operations.withdraw_shared = async (input) => {
    seen.push({ op: "withdraw_shared", input });
    if (mode === "withdraw-fails") {
      return err(
        makeError({
          class: "validation",
          code: "circle.rejected",
          userMessage: "The withdrawal was refused.",
          operatorDetail: "circle.rejected: no membership",
          retryable: false,
        }),
      );
    }
    return ok({ removed: 1 });
  };
  const settings = createContractDouble(settingsContract);
  const records = createContractDouble(recordsContract);
  settings.operations.request_deletion = async (input) => {
    seen.push({ op: "request_deletion", input });
    if (mode === "refused") {
      return err(
        makeError({
          class: "validation",
          code: "settings.rejected",
          userMessage: "The confirmation text does not match.",
          operatorDetail: "settings.rejected: wrong confirmation",
          retryable: false,
        }),
      );
    }
    return ok(grant);
  };
  records.operations.delete_records = async (input) => {
    seen.push({ op: "delete_records", input });
    if (mode === "cloud-kept") {
      return err(
        makeError({
          class: "upstream_unavailable",
          code: "records.store_unavailable",
          userMessage: "The cloud copy could not be removed.",
          operatorDetail: "records.store_unavailable: dial timed out",
          retryable: true,
        }),
      );
    }
    if (mode === "purge-fails") {
      return err(
        makeError({
          class: "internal",
          code: "records.store_unavailable",
          userMessage: "The device store is unavailable.",
          operatorDetail: "records.store_unavailable: disk locked",
          retryable: true,
        }),
      );
    }
    return ok({ removed: 3 });
  };
  return { ctx: moduleContext("workspace", { settings, records, circle }), seen };
}

describe("delete_account", () => {
  it("the exact confirmation records a request and purges the records", async () => {
    const h = harness();
    const out = await deleteAccount(h.ctx, { opId: "op-1", confirmation: "DELETE" });
    expect(out).toEqual({ status: "ok", value: grant });
    const ops = h.seen.map((entry) => (entry as { op: string }).op);
    expect(ops).toEqual(["withdraw_shared", "request_deletion", "delete_records"]);
  });

  it("a wrong confirmation changes nothing", async () => {
    const h = harness("refused");
    const out = await deleteAccount(h.ctx, { opId: "op-1", confirmation: "nope" });
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.rejected");
    expect(h.seen.map((entry) => (entry as { op: string }).op)).toEqual(["withdraw_shared", "request_deletion"]);
  });

  it("a purge failure keeps the request and reports it", async () => {
    const h = harness("purge-fails");
    const out = await deleteAccount(h.ctx, { opId: "op-1", confirmation: "DELETE" });
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("records.store_unavailable");
    expect(out.error.operatorDetail).toContain("req-1");
  });

  it("a cloud copy that cannot be removed is workspace.store_unavailable with the request id", async () => {
    const h = harness("cloud-kept");
    const out = await deleteAccount(h.ctx, { opId: "op-1", confirmation: "DELETE" });
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.store_unavailable");
    expect(out.error.class).toBe("upstream_unavailable");
    expect(out.error.userMessage).toBe("The cloud copy could not be removed.");
    expect(out.error.operatorDetail).toContain("requestId=req-1");
    expect(out.error.retryable).toBe(true);
  });

  it("shared copies are withdrawn before anything is deleted", async () => {
    const h = harness();
    const out = await deleteAccount(h.ctx, { opId: "op-1", confirmation: "DELETE" });
    expect(out.status).toBe("ok");
    expect(h.seen[0]).toEqual({ op: "withdraw_shared", input: { opId: "op-1:cir" } });
    expect(h.seen.map((entry) => (entry as { op: string }).op)).toEqual([
      "withdraw_shared",
      "request_deletion",
      "delete_records",
    ]);
  });

  it("a withdrawal that fails deletes nothing", async () => {
    const h = harness("withdraw-fails");
    const out = await deleteAccount(h.ctx, { opId: "op-1", confirmation: "DELETE" });
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.rejected");
    expect(h.seen.map((entry) => (entry as { op: string }).op)).toEqual(["withdraw_shared"]);
  });

  it("the same operation id changes nothing more", async () => {
    const h = harness();
    const first = await deleteAccount(h.ctx, { opId: "op-1", confirmation: "DELETE" });
    const second = await deleteAccount(h.ctx, { opId: "op-1", confirmation: "DELETE" });
    expect(second).toEqual(first);
  });
});
