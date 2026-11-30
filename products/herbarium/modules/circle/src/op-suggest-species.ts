import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import type { In, Out } from "./types.js";
import { inserted, nowIso, refuse, selected } from "./common.js";
import { caller, eventOf, suggestionLine } from "./who.js";
import { mayAct } from "./access.js";

function replayedEvent(replay: Record<string, unknown>): Out<"suggest_species"> {
  return {
    event: eventOf({
      kind: "suggestion",
      actor: String(replay["author_name"]),
      at: String(replay["occurred_at"]),
      text: suggestionLine(replay),
      specimenId: String(replay["specimen_id"]),
      id: String(replay["id"]),
    }),
  };
}

async function storeSuggestion(
  ctx: ModuleContext,
  me: { id: string; name: string },
  input: In<"suggest_species">,
): Promise<{ id: string; at: string }> {
  const at = nowIso();
  const id = await inserted(ctx, "suggestion", {
    specimen_id: input.specimenId,
    taxon_id: input.taxonId,
    taxon_name: input.taxonName ?? "",
    traits_json: JSON.stringify(input.traits),
    author_id: me.id,
    author_name: me.name,
    occurred_at: at,
    op_id: input.opId,
  });
  return { id, at };
}

export async function suggestSpecies(
  ctx: ModuleContext,
  input: In<"suggest_species">,
): Promise<Result<Out<"suggest_species">>> {
  const me = caller(ctx);
  if (me === null) return refuse("no principal");
  if (!(await mayAct(ctx, input.specimenId))) return refuse("not shared with you");
  const replay = (await selected(ctx, "suggestion", { op_id: input.opId }))[0];
  if (replay !== undefined) return ok(replayedEvent(replay));
  const { id, at } = await storeSuggestion(ctx, me, input);
  return ok({
    event: eventOf({
      kind: "suggestion",
      actor: me.name,
      at,
      text: suggestionLine({
        taxon_id: input.taxonId,
        taxon_name: input.taxonName ?? "",
        traits_json: JSON.stringify(input.traits),
      }),
      specimenId: input.specimenId,
      id,
    }),
  });
}
