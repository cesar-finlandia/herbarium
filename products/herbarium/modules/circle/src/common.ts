import { err, makeError } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";

export function refuse(detail: string): Result<never> {
  return err(
    makeError({
      class: "validation",
      code: "circle.rejected",
      userMessage: "The request was refused and nothing was changed.",
      operatorDetail: `circle.rejected: ${detail}`,
      retryable: false,
    }),
  );
}

export function clash(detail: string): Result<never> {
  return err(
    makeError({
      class: "conflict",
      code: "circle.conflict",
      userMessage: "The state changed since it was read; read again and retry.",
      operatorDetail: `circle.conflict: ${detail}`,
      retryable: false,
    }),
  );
}

export function unavailable(detail: string): Result<never> {
  return err(
    makeError({
      class: "upstream_unavailable",
      code: "circle.store_unavailable",
      userMessage: "The cloud store could not be reached or did not accept the change.",
      operatorDetail: `circle.store_unavailable: ${detail}`,
      retryable: true,
    }),
  );
}

export function missing(detail: string): Result<never> {
  return err(
    makeError({
      class: "not_found",
      code: "circle.not_found",
      userMessage: "The record does not exist for this account.",
      operatorDetail: `circle.not_found: ${detail}`,
      retryable: false,
    }),
  );
}

export async function selected(
  ctx: ModuleContext,
  entity: string,
  where: Record<string, unknown>,
): Promise<Record<string, unknown>[]> {
  const found = await ctx.db.select(entity, where);
  if (found.status !== "ok") throw new Error(`circle.db: select ${entity} failed`);
  return found.value;
}

export async function inserted(
  ctx: ModuleContext,
  entity: string,
  row: Record<string, unknown>,
): Promise<string> {
  const made = await ctx.db.insert(entity, row);
  if (made.status !== "ok") throw new Error(`circle.db: insert ${entity} failed`);
  return made.value.id;
}

export function nowIso(): string {
  return new Date().toISOString().slice(0, 19) + "Z";
}

export function pageWindow(args: {
  cursor?: string;
  limit?: number;
}): { offset: number; limit: number } {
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
