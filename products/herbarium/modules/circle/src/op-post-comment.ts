import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import type { In, Out } from "./types.js";
import { inserted, nowIso, refuse, selected } from "./common.js";
import { caller, eventOf } from "./who.js";
import { mayAct } from "./access.js";

function replayedEvent(replay: Record<string, unknown>): Out<"post_comment"> {
  return {
    event: eventOf({
      kind: "comment",
      actor: String(replay["author_name"]),
      at: String(replay["occurred_at"]),
      text: String(replay["text"]),
      specimenId: String(replay["specimen_id"]),
      id: String(replay["id"]),
    }),
  };
}

async function storeComment(
  ctx: ModuleContext,
  me: { id: string; name: string },
  input: In<"post_comment">,
): Promise<{ id: string; at: string }> {
  const at = nowIso();
  const id = await inserted(ctx, "comment", {
    specimen_id: input.specimenId,
    text: input.text,
    author_id: me.id,
    author_name: me.name,
    occurred_at: at,
    removed: false,
    op_id: input.opId,
  });
  return { id, at };
}

export async function postComment(
  ctx: ModuleContext,
  input: In<"post_comment">,
): Promise<Result<Out<"post_comment">>> {
  if (input.text.trim() === "") return refuse("text");
  const me = caller(ctx);
  if (me === null) return refuse("no principal");
  if (!(await mayAct(ctx, input.specimenId))) return refuse("not shared with you");
  const replay = (await selected(ctx, "comment", { op_id: input.opId }))[0];
  if (replay !== undefined) return ok(replayedEvent(replay));
  const { id, at } = await storeComment(ctx, me, input);
  const event = {
    kind: "comment" as const,
    actor: me.name,
    at,
    text: input.text,
    specimenId: input.specimenId,
    id,
  };
  return ok({ event: eventOf(event) });
}
