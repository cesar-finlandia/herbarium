import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { ok } from "@fp/kernel";
import { contract as circleContract } from "../../circle/contract/index.js";
import { contract as recordsContract } from "../../records/contract/index.js";
import { missing } from "../src/common.js";
import { manageCircle } from "../src/op-manage-circle.js";
import { moduleContext } from "./support/context.js";

const AT = "2026-11-24T09:00:00.000Z";

function member(id: string, name: string, role: string): unknown {
  return { id, who: { displayName: name, role }, since: AT };
}

function harness(): { ctx: ReturnType<typeof moduleContext>; seen: unknown[] } {
  const seen: unknown[] = [];
  const circle = createContractDouble(circleContract);
  circle.operations.invite_member = async (input) => {
    seen.push({ op: "invite_member", input });
    return ok({ invitationId: "inv-1" });
  };
  circle.operations.accept_invitation = async (input) => {
    seen.push({ op: "accept_invitation", input });
    return ok({ dayLogId: "dl-1" });
  };
  circle.operations.remove_member = async (input) => {
    seen.push({ op: "remove_member", input });
    return ok({ removed: true });
  };
  circle.operations.share_scope = async (input) => {
    seen.push({ op: "share_scope", input });
    return ok({ members: [member("m-1", "Ana", "owner")], sensitiveWithheld: 1 });
  };
  const records = createContractDouble(recordsContract);
  records.operations.list_day_logs = async () => ok({ items: [], nextCursor: "" });
  return { ctx: moduleContext("workspace", { circle, records }), seen };
}

// The circle answers `not_found` when the day log has no members and no specimens:
// a fresh account opening the circle page before anything is shared.
function emptyCircle(): { ctx: ReturnType<typeof moduleContext>; seen: unknown[] } {
  const seen: unknown[] = [];
  const circle = createContractDouble(circleContract);
  circle.operations.invite_member = async (input) => {
    seen.push({ op: "invite_member", input });
    return ok({ invitationId: "inv-1" });
  };
  circle.operations.share_scope = async (input) => {
    seen.push({ op: "share_scope", input });
    return missing("day_log");
  };
  const records = createContractDouble(recordsContract);
  records.operations.list_day_logs = async () => ok({ items: [], nextCursor: "" });
  return { ctx: moduleContext("workspace", { circle, records }), seen };
}

describe("manage_circle", () => {
  it("an invitation returns its id and the members", async () => {
    const h = harness();
    const out = await manageCircle(h.ctx, {
      opId: "op-1",
      dayLogId: "dl-1",
      action: "invite",
      email: "ana@example.com",
    });
    expect(out).toEqual({
      status: "ok",
      value: {
        members: [member("m-1", "Ana", "owner")],
        invitationId: "inv-1",
        sensitiveWithheld: 1,
      },
    });
    expect(h.seen[0]).toEqual({
      op: "invite_member",
      input: { opId: "op-1", dayLogId: "dl-1", email: "ana@example.com" },
    });
  });

  it("accepting joins the circle", async () => {
    const h = harness();
    const out = await manageCircle(h.ctx, {
      opId: "op-1",
      dayLogId: "dl-1",
      action: "accept",
      invitationId: "inv-1",
    });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.invitationId).toBeUndefined();
    expect(out.value.members).toEqual([member("m-1", "Ana", "owner")]);
    expect(h.seen[0]).toEqual({
      op: "accept_invitation",
      input: { opId: "op-1", invitationId: "inv-1" },
    });
  });

  it("the owner removes a member", async () => {
    const h = harness();
    const out = await manageCircle(h.ctx, {
      opId: "op-1",
      dayLogId: "dl-1",
      action: "remove",
      memberId: "m-2",
    });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.members).toEqual([member("m-1", "Ana", "owner")]);
    expect(h.seen[0]).toEqual({
      op: "remove_member",
      input: { opId: "op-1", dayLogId: "dl-1", memberId: "m-2" },
    });
  });

  it("list returns the members and the withheld count", async () => {
    const h = harness();
    const out = await manageCircle(h.ctx, { opId: "op-1", dayLogId: "dl-1", action: "list" });
    expect(out).toEqual({
      status: "ok",
      value: { members: [member("m-1", "Ana", "owner")], sensitiveWithheld: 1 },
    });
    expect(h.seen).toEqual([{ op: "share_scope", input: { dayLogId: "dl-1" } }]);
  });

  it("an invite without an email is refused", async () => {
    const h = harness();
    const out = await manageCircle(h.ctx, { opId: "op-1", dayLogId: "dl-1", action: "invite" });
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.rejected");
    expect(h.seen).toEqual([]);
  });

  it("list on an empty circle answers ok with no members (E2E-43 F-43-12)", async () => {
    const h = emptyCircle();
    const out = await manageCircle(h.ctx, { opId: "op-1", dayLogId: "dl-1", action: "list" });
    expect(out).toEqual({ status: "ok", value: { members: [], sensitiveWithheld: 0 } });
    expect(h.seen).toEqual([{ op: "share_scope", input: { dayLogId: "dl-1" } }]);
  });

  it("the circle receives the day-log key", async () => {
    const seen: unknown[] = [];
    const circle = createContractDouble(circleContract);
    circle.operations.invite_member = async (input) => {
      seen.push({ op: "invite_member", input });
      return ok({ invitationId: "inv-1" });
    };
    circle.operations.share_scope = async (input) => {
      seen.push({ op: "share_scope", input });
      return ok({ members: [member("m-1", "Ana", "owner")], sensitiveWithheld: 1 });
    };
    const records = createContractDouble(recordsContract);
    records.operations.list_day_logs = async () =>
      ok({
        items: [{ id: "dl-1", label: { name: "Dawn walk" }, when: { day: AT, specimenCount: 1 } }],
        nextCursor: "",
        keys: [{ dayLogId: "dl-1", key: "key-1" }],
      });
    const out = await manageCircle(moduleContext("workspace", { circle, records }), {
      opId: "op-1",
      dayLogId: "dl-1",
      action: "invite",
      email: "ana@example.com",
    });
    expect(out.status).toBe("ok");
    expect(seen).toEqual([
      { op: "invite_member", input: { opId: "op-1", dayLogId: "key-1", email: "ana@example.com" } },
      { op: "share_scope", input: { dayLogId: "key-1" } },
    ]);
  });

  it("acting on a missing day log still answers not_found", async () => {
    const h = emptyCircle();
    const out = await manageCircle(h.ctx, {
      opId: "op-1",
      dayLogId: "dl-1",
      action: "invite",
      email: "ana@example.com",
    });
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.not_found");
  });
});
