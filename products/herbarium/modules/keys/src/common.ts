import { err, makeError } from "@fp/kernel";
import type { Result } from "@fp/kernel";

export function refuse(detail: string): Result<never> {
  return err(
    makeError({
      class: "validation",
      code: "keys.rejected",
      userMessage: "The request was refused and nothing was changed.",
      operatorDetail: `keys.rejected: ${detail}`,
      retryable: false,
    }),
  );
}

export function clash(detail: string): Result<never> {
  return err(
    makeError({
      class: "conflict",
      code: "keys.conflict",
      userMessage: "The state changed since it was read; read again and retry.",
      operatorDetail: `keys.conflict: ${detail}`,
      retryable: false,
    }),
  );
}

export function missing(detail: string): Result<never> {
  return err(
    makeError({
      class: "not_found",
      code: "keys.not_found",
      userMessage: "The record does not exist for this account.",
      operatorDetail: `keys.not_found: ${detail}`,
      retryable: false,
    }),
  );
}

export function nowIso(): string {
  return `${new Date().toISOString().slice(0, 19)}Z`;
}

export function pageWindow(args: { cursor?: string; limit?: number }): {
  offset: number;
  limit: number;
} {
  const offset = Number(args.cursor ?? "0");
  const safe = Number.isInteger(offset) && offset >= 0 ? offset : 0;
  return { offset: safe, limit: args.limit ?? 25 };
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
