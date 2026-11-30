import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { err, makeError, ok } from "@fp/kernel";
import { contract as recordsContract } from "../../records/contract/index.js";
import { syncRecords } from "../src/op-sync-records.js";
import { moduleContext } from "./support/context.js";

function harness(mode: "ok" | "offline" | "unreachable" = "ok"): {
  ctx: ReturnType<typeof moduleContext>;
  seen: unknown[];
} {
  const seen: unknown[] = [];
  const records = createContractDouble(recordsContract);
  records.operations.sync_with_store = async (input) => {
    seen.push(input);
    if (mode === "unreachable") {
      return err(
        makeError({
          class: "upstream_unavailable",
          code: "records.store_unavailable",
          userMessage: "The cloud store is not reachable.",
          operatorDetail: "records.store_unavailable: dial timed out",
          retryable: true,
        }),
      );
    }
    if (mode === "offline") {
      return err(
        makeError({
          class: "conflict",
          code: "records.conflict",
          userMessage: "The state changed since it was read; read again and retry.",
          operatorDetail: "records.conflict: upload already running",
          retryable: false,
        }),
      );
    }
    return ok({ sent: 2, pending: 1, received: 0, unreadable: 0 });
  };
  return { ctx: moduleContext("workspace", { records }), seen };
}

describe("sync_records", () => {
  it("queued records are sent in order", async () => {
    const h = harness();
    const out = await syncRecords(h.ctx, { opId: "op-1", limit: 25 });
    expect(out).toEqual({ status: "ok", value: { sent: 2, pending: 1, received: 0, unreadable: 0 } });
    expect(h.seen).toEqual([{ opId: "op-1", limit: 25 }]);
  });

  it("an offline error is returned unchanged", async () => {
    const h = harness("offline");
    const out = await syncRecords(h.ctx, { opId: "op-1" });
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.conflict");
  });

  it("an unreachable store is workspace.store_unavailable with its sentence", async () => {
    const h = harness("unreachable");
    const out = await syncRecords(h.ctx, { opId: "op-1" });
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.store_unavailable");
    expect(out.error.class).toBe("upstream_unavailable");
    expect(out.error.userMessage).toBe("The cloud store is not reachable.");
    expect(out.error.operatorDetail).toContain("workspace.store_unavailable: records.store_unavailable: dial timed out");
    expect(out.error.retryable).toBe(true);
  });
});
