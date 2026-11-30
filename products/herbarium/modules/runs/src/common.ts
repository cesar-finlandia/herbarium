import { err, makeError } from "@fp/kernel";
import type { Result } from "@fp/kernel";

export function refuse(detail: string): Result<never> {
  return err(makeError({
    class: "validation",
    code: "runs.rejected",
    userMessage: "The request was refused and nothing was changed.",
    operatorDetail: `runs.rejected: ${detail}`,
    retryable: false,
  }));
}

export function clash(detail: string): Result<never> {
  return err(makeError({
    class: "conflict",
    code: "runs.conflict",
    userMessage: "The state changed since it was read; read again and retry.",
    operatorDetail: `runs.conflict: ${detail}`,
    retryable: false,
  }));
}

export function missing(detail: string): Result<never> {
  return err(makeError({
    class: "not_found",
    code: "runs.not_found",
    userMessage: "The record does not exist for this account.",
    operatorDetail: `runs.not_found: ${detail}`,
    retryable: false,
  }));
}

export function unavailable(userMessage: string, detail: string): Result<never> {
  return err(makeError({
    class: "upstream_unavailable",
    code: "runs.model_unavailable",
    userMessage,
    operatorDetail: `runs.model_unavailable: ${detail}`,
    retryable: true,
  }));
}

export function nowIso(): string {
  return new Date().toISOString().slice(0, 19) + "Z";
}

export function pageWindow(
  args: { cursor?: string; limit?: number },
): { offset: number; limit: number } {
  const offset = Number(args.cursor ?? "0");
  const start = Number.isInteger(offset) && offset >= 0 ? offset : 0;
  return { offset: start, limit: args.limit ?? 25 };
}

export function pageOf<T>(
  rows: T[],
  window: { offset: number; limit: number },
): { items: T[]; nextCursor: string } {
  if (rows.length <= window.limit) return { items: rows, nextCursor: "" };
  return {
    items: rows.slice(0, window.limit),
    nextCursor: String(window.offset + window.limit),
  };
}

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}
