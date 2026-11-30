import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { SENTENCES } from "./sentences.js";
import type { In, Out } from "./types.js";

export async function explainIssue(
  ctx: ModuleContext,
  input: In<"explain_issue">,
): Promise<Result<Out<"explain_issue">>> {
  void ctx;
  const base = SENTENCES[input.issue.what.rule];
  const fix = input.issue.where.fix;
  if (fix === undefined) return { status: "ok", value: { text: base } };
  const bare = fix.endsWith(".") ? fix.slice(0, -1) : fix;
  return { status: "ok", value: { text: `${base} Next: ${bare}.` } };
}
