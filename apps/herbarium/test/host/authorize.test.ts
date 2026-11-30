// Operator guard of herbarium: the operator console is reachable only by the operator.
// Run from the repository root:
// pnpm product verify vitest apps/herbarium/test/host/authorize.test.ts --expect 3
import { describe, expect, it } from "vitest";
import { MEMBER_OPERATIONS, OPERATOR_OPERATIONS, authorize, memberAllowed } from "../../src/server/authorize.js";

describe("herbarium operator guard", () => {
  it("a non-operator is refused workspace.operate_platform and settings.set_operator_flag", () => {
    const guard = authorize(false);
    for (const name of OPERATOR_OPERATIONS) {
      const [module, operation] = name.split(".") as [string, string];
      expect(guard({ module, operation }, operation)).toBe(false);
    }
  });

  it("an operator is allowed", () => {
    const guard = authorize(true);
    for (const name of OPERATOR_OPERATIONS) {
      const [module, operation] = name.split(".") as [string, string];
      expect(guard({ module, operation }, operation)).toBe(true);
    }
  });

  it("every other operation is allowed for both", () => {
    const others = [
      { module: "workspace", operation: "list_day_logs" },
      { module: "circle", operation: "activity_timeline" },
      { module: "settings", operation: "spend_summary" },
    ];
    for (const envelope of others) {
      expect(authorize(false)(envelope, envelope.operation)).toBe(true);
      expect(authorize(true)(envelope, envelope.operation)).toBe(true);
    }
  });
});

describe("herbarium member gate (order 015: an invitation must not open the whole account)", () => {
  it("an owner or admin may call every operation", () => {
    for (const role of ["owner", "admin"]) {
      expect(memberAllowed("workspace", "manage_records", role)).toBe(true);
      expect(memberAllowed("records", "add_specimen", role)).toBe(true);
      expect(memberAllowed("circle", "invite_member", role)).toBe(true);
      expect(memberAllowed("settings", "spend_summary", role)).toBe(true);
    }
  });

  it("a member may call only the nine circle operations", () => {
    expect(MEMBER_OPERATIONS).toEqual([
      "circle.accept_invitation",
      "circle.activity_timeline",
      "circle.post_comment",
      "circle.remove_comment",
      "circle.suggest_species",
      "circle.validate_record",
      "circle.share_scope",
      "circle.list_shared",
      "circle.read_shared",
    ]);
    for (const operation of [
      "accept_invitation",
      "activity_timeline",
      "post_comment",
      "remove_comment",
      "suggest_species",
      "validate_record",
      "share_scope",
      "list_shared",
      "read_shared",
    ]) {
      expect(memberAllowed("circle", operation, "member")).toBe(true);
    }
  });

  it("a member is refused everything else, including circle operations outside the six", () => {
    const refused: Array<[string, string]> = [
      ["workspace", "manage_records"],
      ["workspace", "operate_platform"],
      ["records", "add_specimen"],
      ["keys", "import_pack"],
      ["settings", "spend_summary"],
      ["circle", "invite_member"],
      ["circle", "manage_circle"],
    ];
    for (const [module, operation] of refused) {
      expect(memberAllowed(module, operation, "member")).toBe(false);
    }
  });

  it("an unknown role is treated as a member", () => {
    expect(memberAllowed("workspace", "list_day_logs", undefined)).toBe(false);
    expect(memberAllowed("circle", "suggest_species", undefined)).toBe(true);
  });
});
