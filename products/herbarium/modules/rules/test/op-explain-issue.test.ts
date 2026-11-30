import { describe, expect, it } from "vitest";
import { SENTENCES } from "../src/sentences.js";
import { explainIssue } from "../src/op-explain-issue.js";
import { moduleContext } from "./support/context.js";

const RULES = ["required_traits", "admits_one_key", "verdict_cited", "confirmation_present", "provenance_stated"] as const;

function issueOf(rule: (typeof RULES)[number], fix?: string) {
  return {
    id: "i1",
    what: { rule, severity: "error" as const, message: "A different message." },
    where: { specimenIds: ["sp1"], ...(fix === undefined ? {} : { fix }) },
  };
}

describe("explain_issue", () => {
  it("each of the five rules has its sentence", async () => {
    const ctx = moduleContext("rules");
    for (const rule of RULES) {
      expect(await explainIssue(ctx, { issue: issueOf(rule) })).toEqual({ status: "ok", value: { text: SENTENCES[rule] } });
    }
  });

  it("a fix is appended as Next", async () => {
    const ctx = moduleContext("rules");
    expect(await explainIssue(ctx, { issue: issueOf("required_traits", "Observe leaf") })).toEqual({
      status: "ok",
      value: { text: `${SENTENCES.required_traits} Next: Observe leaf.` },
    });
  });

  it("a fix that ends with a period gets one period", async () => {
    const ctx = moduleContext("rules");
    const result = await explainIssue(ctx, { issue: issueOf("admits_one_key", "Observe bark.") });
    if (result.status !== "ok") throw new Error("expected ok");
    expect(result.value.text).toBe(`${SENTENCES.admits_one_key} Next: Observe bark.`);
    expect(result.value.text.endsWith("bark.")).toBe(true);
    expect(result.value.text.endsWith("bark..")).toBe(false);
  });
});
