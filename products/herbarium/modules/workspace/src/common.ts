import { err, makeError } from "@fp/kernel";
import type { PlatformError, Result } from "@fp/kernel";

export function refuse(detail: string): Result<never> {
  return err(
    makeError({
      class: "validation",
      code: "workspace.rejected",
      userMessage: "The request was refused and nothing was changed.",
      operatorDetail: `workspace.rejected: ${detail}`,
      retryable: false,
    }),
  );
}

export function missing(detail: string): Result<never> {
  return err(
    makeError({
      class: "not_found",
      code: "workspace.not_found",
      userMessage: "The record does not exist for this account.",
      operatorDetail: `workspace.not_found: ${detail}`,
      retryable: false,
    }),
  );
}

export function clash(detail: string): Result<never> {
  return err(
    makeError({
      class: "conflict",
      code: "workspace.conflict",
      userMessage: "The state changed since it was read; read again and retry.",
      operatorDetail: `workspace.conflict: ${detail}`,
      retryable: false,
    }),
  );
}

export function storeUnavailable(error: PlatformError): Result<never> {
  return err(
    makeError({
      class: "upstream_unavailable",
      code: "workspace.store_unavailable",
      userMessage: error.userMessage,
      operatorDetail: `workspace.store_unavailable: ${error.operatorDetail}`,
      retryable: true,
    }),
  );
}

export function nowIso(): string {
  return new Date().toISOString().slice(0, 19) + "Z";
}

export function mapDownstream(result: {
  status: "error";
  error: PlatformError;
}): Result<never> {
  if (result.error.class === "validation") return refuse(result.error.userMessage);
  if (result.error.class === "not_found") return missing(result.error.userMessage);
  if (result.error.class === "conflict") return clash(result.error.userMessage);
  if (result.error.class === "upstream_unavailable") {
    // the platform's code for a service that could not answer: workspace declares no such error,
    // and the person is told in the service's own words (which lane is missing)
    return err(makeError({ ...result.error, code: "module.unavailable" }));
  }
  return result;
}
