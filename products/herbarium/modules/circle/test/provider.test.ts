import { describe, expect, it } from "vitest";
import { ok } from "@fp/kernel";
import { provider } from "../src/provider.js";
import { contract } from "../contract/index.js";
import { moduleContext } from "./support/context.js";

const NAMES = ["invite_member", "accept_invitation", "remove_member", "post_comment", "remove_comment", "suggest_species", "validate_record", "activity_timeline", "share_scope", "circle_count", "publish_record", "withdraw_shared", "list_shared", "read_shared", "remember_circle", "list_circles"] as const;

describe("provider", () => {
  it("the provider offers exactly the operations of plans up to 03: invite_member, accept_invitation, remove_member, post_comment, remove_comment, suggest_species, validate_record, activity_timeline, share_scope, circle_count, publish_record, withdraw_shared, list_shared, read_shared, remember_circle, list_circles", () => {
    expect(Object.keys(provider(moduleContext("circle")).operations).sort()).toEqual([...NAMES].sort());
  });

  it("every operation of the provider returns a Result for the contract's first example", async () => {
    const ctx = moduleContext("circle", { records: { operations: { list_records: async () => ok({ items: [], nextCursor: "" }) } } });
    const impl = provider(ctx);
    for (const name of NAMES) {
      const example = contract.operations[name].examples[0];
      const operation = impl.operations[name];
      if (example === undefined || operation === undefined) throw new Error(`missing ${name}`);
      expect(await operation(example.input, ctx)).toHaveProperty("status");
    }
  });
});
