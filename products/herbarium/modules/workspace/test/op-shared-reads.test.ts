import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { err, makeError, ok } from "@fp/kernel";
import { contract as circleContract } from "../../circle/contract/index.js";
import { listCircles, listShared, readSharedRecord, rememberCircle } from "../src/op-shared-reads.js";
import { moduleContext } from "./support/context.js";

const AT = "2026-11-24T09:00:00.000Z";

const HEAD = {
  ref: { recordKey: "key-2", dayLog: { key: "key-1", label: { name: "Dawn walk" }, day: AT } },
  status: { identity: { name: "Oak", rank: "species" }, flags: { state: "draft", sensitive: false } },
  tally: { revision: 1, validations: 0, owner: "Ana" },
};

const CONTENT = { traits: [{ trait: "leaf.margin", value: "lobed" }], photos: [] };

const EVENT = {
  id: "ev-1",
  who: { kind: "comment" as const, actor: "Ana", at: AT },
  what: { text: "One sentence.", specimenId: "key-2" },
};

function harness(known: boolean): ReturnType<typeof moduleContext> {
  const circle = createContractDouble(circleContract);
  circle.operations.list_shared = async () => ok({ items: [HEAD], nextCursor: "" });
  circle.operations.read_shared = async () => {
    if (!known) {
      return err(
        makeError({
          class: "not_found",
          code: "circle.not_found",
          userMessage: "Missing.",
          operatorDetail: "circle.not_found: no record",
          retryable: false,
        }),
      );
    }
    return ok({ head: HEAD, content: CONTENT, viewer: "member" });
  };
  circle.operations.activity_timeline = async () => ok({ items: [EVENT], nextCursor: "" });
  circle.operations.remember_circle = async () => ok({ remembered: true });
  circle.operations.list_circles = async () =>
    ok({ circles: [{ circle: "id-1", dayLogKey: "key-1", owner: "Ana" }] });
  return moduleContext("workspace", { circle });
}

describe("shared reads", () => {
  it("the shared list is the circle's list", async () => {
    const out = await listShared(harness(true), {});
    expect(out).toEqual({ status: "ok", value: { items: [HEAD], nextCursor: "" } });
  });

  it("a shared record carries its content and activity", async () => {
    const out = await readSharedRecord(harness(true), { recordKey: "key-2" });
    expect(out).toEqual({
      status: "ok",
      value: { record: { head: HEAD, content: CONTENT }, viewer: "member", activity: [EVENT] },
    });
  });

  it("a record outside the circle is not_found", async () => {
    const out = await readSharedRecord(harness(false), { recordKey: "key-9" });
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.not_found");
  });

  it("a joined circle is remembered and listed", async () => {
    const ctx = harness(true);
    const remembered = await rememberCircle(ctx, {
      opId: "op-1",
      circle: "id-1",
      dayLogKey: "key-1",
      owner: "Ana",
    });
    expect(remembered).toEqual({ status: "ok", value: { remembered: true } });
    const listed = await listCircles(ctx, {});
    expect(listed).toEqual({
      status: "ok",
      value: { circles: [{ circle: "id-1", dayLogKey: "key-1", owner: "Ana" }] },
    });
  });
});
