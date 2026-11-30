import { err, makeError } from "@fp/kernel";
import type { Result } from "@fp/kernel";

export function missing(detail: string): Result<never> {
  return err(
    makeError({
      class: "not_found",
      code: "places.not_found",
      userMessage: "The record does not exist for this account.",
      operatorDetail: `places.not_found: ${detail}`,
      retryable: false,
    }),
  );
}

export function refuse(detail: string): Result<never> {
  return err(
    makeError({
      class: "validation",
      code: "places.rejected",
      userMessage: "The request was refused and nothing was changed.",
      operatorDetail: `places.rejected: ${detail}`,
      retryable: false,
    }),
  );
}

export function nowIso(): string {
  return new Date().toISOString().slice(0, 19) + "Z";
}
