import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { admit } from "./admit.js";
import { loadKeyIndex } from "./key-index.js";
import { admissionIssue, gapMinOf, requiredIssue, scopeOf } from "./op-check-steps.js";
import type { In, Out } from "./types.js";

export async function check(ctx: ModuleContext, input: In<"check">): Promise<Result<Out<"check">>> {
  const loaded = await loadKeyIndex(ctx, input.packIds ?? []);
  if (loaded.status === "error") return loaded;
  const admitted = admit(loaded.value, input.traits, gapMinOf(ctx.config["fit_gap_min"]));
  const tag = input.specimenIds.join("+");
  const issues: Out<"check">["issues"] = [];
  const scope = scopeOf(loaded.value, admitted);
  const required = requiredIssue(loaded.value, scope, input, tag);
  if (required !== undefined) issues.push(required);
  const admission = admissionIssue(admitted, input.specimenIds, tag);
  if (admission !== undefined) issues.push(admission);
  const errors = issues.filter((issue) => issue.what.severity === "error").length;
  const warnings = issues.filter((issue) => issue.what.severity === "warning").length;
  return { status: "ok", value: { issues, errors, warnings } };
}
