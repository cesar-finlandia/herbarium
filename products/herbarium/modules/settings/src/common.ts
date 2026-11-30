import { err, makeError } from "@fp/kernel";
import type { Result } from "@fp/kernel";

export function refuse(detail: string): Result<never> {
  return err(
    makeError({
      class: "validation",
      code: "settings.rejected",
      userMessage: "The request was refused and nothing was changed.",
      operatorDetail: `settings.rejected: ${detail}`,
      retryable: false,
    }),
  );
}

export function nowIso(): string {
  return new Date().toISOString().slice(0, 19) + "Z";
}
