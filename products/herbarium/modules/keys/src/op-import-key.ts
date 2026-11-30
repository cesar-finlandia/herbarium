import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import type { In, Out } from "./types.js";
import { refuse } from "./common.js";
import {
  finalizeImport,
  findReplay,
  insertPhotos,
  insertRules,
  insertTaxa,
  parseContent,
  resolvePack,
} from "./op-import-key-steps.js";

const ACCEPTED = [
  "CC0-1.0",
  "CC-BY-4.0",
  "CC-BY-SA-4.0",
  "CC-BY-NC-4.0",
  "ODbL-1.0",
  "public-domain",
  "own-work",
];

export async function importKey(
  ctx: ModuleContext,
  input: In<"import_key">,
): Promise<Result<Out<"import_key">>> {
  if (!ACCEPTED.includes(input.licence)) return refuse("licence");
  if (input.attribution.trim() === "") return refuse("attribution");
  if (input.title.trim() === "") return refuse("title");
  const replay = await findReplay(ctx, input.opId);
  if (replay !== undefined) {
    return ok({
      packId: String(replay["pack_id"]),
      taxa: Number(replay["taxa_added"]),
      rules: Number(replay["rules_added"]),
      problems: JSON.parse(String(replay["problems_json"])) as string[],
    });
  }
  const parsed = parseContent(input.content);
  const pack = await resolvePack(ctx, input);
  if (pack.status === "error") return pack;
  const refs = await insertTaxa(ctx, pack.value.packId, parsed.taxa);
  const ruleOut = await insertRules(ctx, pack.value.packId, parsed.rules, refs);
  const photoOut = await insertPhotos(ctx, pack.value.packId, parsed.photos);
  return finalizeImport(ctx, {
    pack: pack.value,
    input,
    counts: {
      taxaAdded: refs.taxaAdded,
      rulesAdded: ruleOut.rulesAdded,
      photoBytes: photoOut.photoBytes,
    },
    problems: [...parsed.problems, ...ruleOut.problems, ...photoOut.problems],
  });
}
