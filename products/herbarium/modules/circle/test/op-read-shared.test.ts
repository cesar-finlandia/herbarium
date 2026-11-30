import { describe, expect, it } from "vitest";
import type { ModuleContext } from "@fp/contract";
import { listShared } from "../src/op-list-shared.js";
import { publishRecord } from "../src/op-publish-record.js";
import { readShared } from "../src/op-read-shared.js";
import type { In } from "../src/types.js";
import { moduleContext, withPrincipal } from "./support/context.js";

const DAY_ONE = "2026-11-24T09:00:00.000Z";
const DAY_TWO = "2026-11-25T09:00:00.000Z";
const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10];

function toData(bytes: number[]): string {
  return btoa(String.fromCharCode(...bytes));
}

function ownerCtx(): ModuleContext {
  return withPrincipal(moduleContext("circle"), "p-owner", {
    name: "Owner",
    email: "owner@example.com",
    role: "owner",
  });
}

function makeInput(
  opId: string,
  recordKey: string,
  dayLogKey: string,
  day: string,
  photos: In<"publish_record">["photos"],
): In<"publish_record"> {
  return {
    opId,
    dayLog: { key: dayLogKey, label: { name: "Walk" }, day },
    record: {
      key: recordKey,
      status: {
        identity: { name: "Oak", rank: "species" },
        flags: { state: "confirmed", lane: "in_cloud", sensitive: false },
      },
    },
    traits: [{ trait: "leaf", value: "oval" }],
    photos,
    licence: "CC-BY",
  };
}

function jpegPhoto(): In<"publish_record">["photos"] {
  return [{ organ: "leaf", size: { width: 2, height: 3 }, data: toData(JPEG) }];
}

async function seed(ctx: ModuleContext): Promise<void> {
  const first = await publishRecord(ctx, makeInput("op-1", "r-1", "d-1", DAY_ONE, jpegPhoto()));
  const second = await publishRecord(ctx, makeInput("op-2", "r-2", "d-1", DAY_ONE, []));
  const third = await publishRecord(ctx, makeInput("op-3", "r-3", "d-2", DAY_TWO, []));
  if (first.status !== "ok" || second.status !== "ok" || third.status !== "ok") {
    throw new Error("expected publishes");
  }
  const member = await ctx.db.insert("circle_member", {
    day_log_id: "d-1",
    principal_id: "p-bo",
    display_name: "Bo",
    role: "member",
    since: DAY_ONE,
    op_id: "seed-bo",
    email: "bo@example.com",
  });
  if (member.status !== "ok") throw new Error("expected a member");
}

function memberCtx(ctx: ModuleContext): ModuleContext {
  return withPrincipal(ctx, "p-bo", { name: "Bo", email: "bo@example.com" });
}

describe("sharedReads", () => {
  it("the owner lists every shared record", async () => {
    const ctx = ownerCtx();
    await seed(ctx);
    const result = await listShared(ctx, {});
    if (result.status !== "ok") throw new Error("expected a list");
    expect(result.value.items.map((item) => item.ref.recordKey)).toEqual(["r-3", "r-1", "r-2"]);
    expect(result.value.nextCursor).toBe("");
  });

  it("a member lists only the records of their day-log", async () => {
    const ctx = ownerCtx();
    await seed(ctx);
    const result = await listShared(memberCtx(ctx), {});
    if (result.status !== "ok") throw new Error("expected a list");
    expect(result.value.items.map((item) => item.ref.recordKey)).toEqual(["r-1", "r-2"]);
  });

  it("a person outside lists nothing", async () => {
    const ctx = ownerCtx();
    await seed(ctx);
    const outsider = await listShared(withPrincipal(ctx, "p-out"), {});
    const anonymous = await listShared(moduleContext("circle"), {});
    expect(outsider).toEqual({ status: "ok", value: { items: [], nextCursor: "" } });
    expect(anonymous).toEqual({ status: "ok", value: { items: [], nextCursor: "" } });
  });

  it("a member reads traits, photographs and credit", async () => {
    const ctx = ownerCtx();
    await seed(ctx);
    const result = await readShared(memberCtx(ctx), { recordKey: "r-1" });
    if (result.status !== "ok") throw new Error("expected a record");
    expect(result.value.head.ref).toEqual({
      recordKey: "r-1",
      dayLog: { key: "d-1", label: { name: "Walk" }, day: DAY_ONE },
    });
    expect(result.value.content.traits).toEqual([{ trait: "leaf", value: "oval" }]);
    expect(result.value.content.photos).toEqual([
      {
        image: { organ: "leaf", size: { width: 2, height: 3 }, data: toData(JPEG) },
        credit: { licence: "CC-BY", attribution: "Owner" },
      },
    ]);
    expect(result.value.viewer).toBe("member");
    const owned = await readShared(ctx, { recordKey: "r-1" });
    if (owned.status !== "ok") throw new Error("expected a record");
    expect(owned.value.viewer).toBe("owner");
  });

  it("a person outside gets not_found", async () => {
    const ctx = ownerCtx();
    await seed(ctx);
    const outsider = await readShared(withPrincipal(ctx, "p-out"), { recordKey: "r-1" });
    const anonymous = await readShared(moduleContext("circle"), { recordKey: "r-1" });
    const unknown = await readShared(ctx, { recordKey: "r-9" });
    for (const result of [outsider, anonymous, unknown]) {
      expect(result.status).toBe("error");
      if (result.status === "error") expect(result.error.code).toBe("circle.not_found");
    }
  });

  it("validations are counted in the head", async () => {
    const ctx = ownerCtx();
    await seed(ctx);
    for (const [author, op] of [["p-bo", "op-v1"], ["p-ada", "op-v2"]] as const) {
      const made = await ctx.db.insert("validation", {
        specimen_id: "r-1",
        author_id: author,
        author_name: author,
        occurred_at: DAY_ONE,
        op_id: op,
      });
      if (made.status !== "ok") throw new Error("expected a validation");
    }
    const result = await readShared(ctx, { recordKey: "r-1" });
    if (result.status !== "ok") throw new Error("expected a record");
    expect(result.value.head.tally).toEqual({ revision: 1, validations: 2, owner: "Owner" });
  });
});
