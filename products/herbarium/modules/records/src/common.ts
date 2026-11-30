import { err, makeError } from "@fp/kernel";
import type { Result } from "@fp/kernel";

export function refuse(detail: string): Result<never> {
  return err(
    makeError({
      class: "validation",
      code: "records.rejected",
      userMessage: "The request was refused and nothing was changed.",
      operatorDetail: `records.rejected: ${detail}`,
      retryable: false,
    }),
  );
}

export function missing(detail: string): Result<never> {
  return err(
    makeError({
      class: "not_found",
      code: "records.not_found",
      userMessage: "The record does not exist for this account.",
      operatorDetail: `records.not_found: ${detail}`,
      retryable: false,
    }),
  );
}

export function unavailable(userMessage: string, detail: string): Result<never> {
  return err(
    makeError({
      class: "upstream_unavailable",
      code: "records.store_unavailable",
      userMessage,
      operatorDetail: `records.store_unavailable: ${detail}`,
      retryable: true,
    }),
  );
}

export function clash(detail: string): Result<never> {
  return err(
    makeError({
      class: "conflict",
      code: "records.conflict",
      userMessage: "The state changed since it was read; read again and retry.",
      operatorDetail: `records.conflict: ${detail}`,
      retryable: false,
    }),
  );
}

export function nowIso(): string {
  return new Date().toISOString().slice(0, 19) + "Z";
}

export function pageWindow(args: {
  cursor?: string;
  limit?: number;
}): { offset: number; limit: number } {
  const offset = Number(args.cursor ?? "0");
  return {
    offset: Number.isInteger(offset) && offset >= 0 ? offset : 0,
    limit: args.limit ?? 25,
  };
}

export function pageOf<T>(
  rows: T[],
  window: { offset: number; limit: number },
): { items: T[]; nextCursor: string } {
  if (rows.length > window.limit) {
    return {
      items: rows.slice(0, window.limit),
      nextCursor: String(window.offset + window.limit),
    };
  }
  return { items: rows, nextCursor: "" };
}
