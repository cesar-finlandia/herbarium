// @fp/chassis validate — one-round repair
import { z } from "zod";
import type { Result } from "@fp/kernel";
import { ok, err, makeError } from "@fp/kernel";

export async function validateAndRepair<T>(
  schema: z.ZodType<T>,
  raw: unknown,
  repair: (raw: unknown, issues: string[]) => Promise<unknown>
): Promise<Result<T>> {
  const first = schema.safeParse(raw);
  if (first.success) {
    return ok(first.data);
  }
  const issues = first.error.issues.map((i) => i.path.join(".") + ": " + i.message);
  let repairedRaw: unknown;
  try {
    repairedRaw = await repair(raw, issues);
  } catch (e) {
    return err(
      makeError({
        class: "validation",
        code: "chassis.repair_failed",
        userMessage: "Validation failed.",
        operatorDetail: "validateAndRepair: repair threw " + String(e),
        retryable: false,
      })
    );
  }
  const second = schema.safeParse(repairedRaw);
  if (second.success) {
    return ok(second.data);
  }
  const secondIssues = second.error.issues.map((i) => i.path.join(".") + ": " + i.message);
  return err(
    makeError({
      class: "validation",
      code: "chassis.validation_failed",
      userMessage: "Validation failed after repair.",
      operatorDetail: "validateAndRepair: second parse failed " + secondIssues.join("; "),
      retryable: false,
    })
  );
}
