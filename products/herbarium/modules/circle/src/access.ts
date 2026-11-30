import type { ModuleContext } from "@fp/contract";
import { selected } from "./common.js";
import { caller } from "./who.js";

export function accountOwner(ctx: ModuleContext): boolean {
  const role = ctx.config["principal_role"];
  return role === "owner" || role === "admin";
}

export function callerEmail(ctx: ModuleContext): string {
  const email = ctx.config["principal_email"];
  if (typeof email !== "string") return "";
  return email.trim().toLowerCase();
}

export async function memberOf(
  ctx: ModuleContext,
  dayLogKey: string,
  principalId: string,
): Promise<boolean> {
  const rows = await selected(ctx, "circle_member", {
    day_log_id: dayLogKey,
    principal_id: principalId,
  });
  return rows.length > 0;
}

export async function mayAct(ctx: ModuleContext, recordKey: string): Promise<boolean> {
  const me = caller(ctx);
  if (me === null) return false;
  if (accountOwner(ctx)) return true;
  const shared = (await selected(ctx, "shared_record", { record_key: recordKey }))[0];
  if (shared === undefined) return false;
  return memberOf(ctx, String(shared["day_log_key"]), me.id);
}
