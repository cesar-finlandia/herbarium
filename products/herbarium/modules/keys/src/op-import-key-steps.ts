import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import type { ParsedKey } from "./parse-key-table.js";
import { parseKeyTable, parsePdfPage } from "./parse-key-table.js";
import { parseOpenData } from "./parse-open-data.js";
import type { In, Out } from "./types.js";
import { clash, nowIso } from "./common.js";

type Row = Record<string, unknown>;

export async function selected(
  ctx: ModuleContext,
  entity: string,
  where: Row,
): Promise<Row[]> {
  const found = await ctx.db.select(entity, where);
  if (found.status !== "ok") throw new Error(`keys.db: select ${entity} failed`);
  return found.value;
}

export async function inserted(
  ctx: ModuleContext,
  entity: string,
  row: Row,
): Promise<string> {
  const made = await ctx.db.insert(entity, row);
  if (made.status !== "ok") throw new Error(`keys.db: insert ${entity} failed`);
  return made.value.id;
}

export async function findReplay(
  ctx: ModuleContext,
  opId: string,
): Promise<Row | undefined> {
  return (await selected(ctx, "licence_record", { op_id: opId }))[0];
}

export function parseContent(content: string): ParsedKey {
  const head = content.trimStart();
  const firstLine = head.split("\n")[0] ?? "";
  if (head.startsWith("{")) return parseOpenData(content);
  if (/^Page \d/.test(firstLine)) return parsePdfPage(content);
  return parseKeyTable(content);
}

export async function resolvePack(
  ctx: ModuleContext,
  input: In<"import_key">,
): Promise<Result<{ packId: string; packBytes: number }>> {
  const rows = await selected(ctx, "key_pack", { title: input.title, region: input.region });
  const packRow = rows[0];
  if (packRow === undefined) {
    const packId = await inserted(ctx, "key_pack", {
      title: input.title,
      region: input.region,
      licence: input.licence,
      source_url: input.sourceUrl ?? "",
      attribution: input.attribution,
      taxa: 0,
      rules: 0,
      photos: 0,
      bytes: 0,
      updated_at: nowIso(),
    });
    return ok({ packId, packBytes: 0 });
  }
  if (packRow["licence"] !== input.licence) return clash("licence differs from the pack");
  return ok({ packId: String(packRow["id"]), packBytes: Number(packRow["bytes"] ?? 0) });
}

export function taxonRow(
  packId: string,
  parent: string,
  taxon: ParsedKey["taxa"][number],
): Row {
  return {
    pack_id: packId,
    parent_id: parent,
    rank: taxon.rank,
    name: taxon.name,
    authority: taxon.authority,
    common_name: taxon.commonName,
    family: taxon.family,
    description: "",
    nativity: taxon.nativity,
    nativity_region: taxon.nativityRegion,
    status: taxon.status,
    status_source: taxon.statusSource,
  };
}

export async function insertTaxa(
  ctx: ModuleContext,
  packId: string,
  taxa: ParsedKey["taxa"],
): Promise<{
  refToId: Map<string, string>;
  refToName: Map<string, string>;
  taxaAdded: number;
}> {
  const knownRows = await selected(ctx, "taxon", { pack_id: packId });
  const known = new Map(
    knownRows.map((row) => [`${String(row["rank"])}\n${String(row["name"])}`, String(row["id"])]),
  );
  const refToId = new Map<string, string>();
  const refToName = new Map<string, string>();
  const rankOrder = { family: 0, genus: 1, species: 2 };
  let taxaAdded = 0;
  for (const taxon of [...taxa].sort((a, b) => rankOrder[a.rank] - rankOrder[b.rank])) {
    const reused = known.get(`${taxon.rank}\n${taxon.name}`);
    if (reused !== undefined) {
      refToId.set(taxon.ref, reused);
      refToName.set(taxon.ref, taxon.name);
      continue;
    }
    const parent = taxon.parentRef === "" ? "" : (refToId.get(taxon.parentRef) ?? "");
    const id = await inserted(ctx, "taxon", taxonRow(packId, parent, taxon));
    known.set(`${taxon.rank}\n${taxon.name}`, id);
    refToId.set(taxon.ref, id);
    refToName.set(taxon.ref, taxon.name);
    taxaAdded += 1;
  }
  return { refToId, refToName, taxaAdded };
}

export async function insertRules(
  ctx: ModuleContext,
  packId: string,
  rules: ParsedKey["rules"],
  refs: { refToId: Map<string, string>; refToName: Map<string, string> },
): Promise<{ rulesAdded: number; problems: string[] }> {
  const problems: string[] = [];
  const { seenRule, ruleCount } = await collectSeenRules(ctx, packId);
  let rulesAdded = 0;
  for (const rule of rules) {
    const taxonId = refs.refToId.get(rule.taxonRef) ?? "";
    const key = `${taxonId}\n${rule.trait}\n${rule.value}\n${rule.section}`;
    if (seenRule.has(key)) continue;
    const count = ruleCount.get(taxonId) ?? 0;
    if (count >= 50) {
      const name = refs.refToName.get(rule.taxonRef) ?? rule.taxonRef;
      problems.push(`taxon ${name} has more than 50 rules`);
      continue;
    }
    await inserted(ctx, "key_rule", {
      pack_id: packId,
      taxon_id: taxonId,
      trait: rule.trait,
      value: rule.value,
      unit: rule.unit,
      section: rule.section,
      quote: rule.quote,
    });
    seenRule.add(key);
    ruleCount.set(taxonId, count + 1);
    rulesAdded += 1;
  }
  return { rulesAdded, problems };
}

export async function collectSeenRules(
  ctx: ModuleContext,
  packId: string,
): Promise<{ seenRule: Set<string>; ruleCount: Map<string, number> }> {
  const seenRule = new Set<string>();
  const ruleCount = new Map<string, number>();
  const rows = await selected(ctx, "key_rule", { pack_id: packId });
  for (const row of rows) {
    const seen =
      `${String(row["taxon_id"])}\n${String(row["trait"])}` +
      `\n${String(row["value"])}\n${String(row["section"])}`;
    seenRule.add(seen);
    const taxonId = String(row["taxon_id"]);
    ruleCount.set(taxonId, (ruleCount.get(taxonId) ?? 0) + 1);
  }
  return { seenRule, ruleCount };
}

export async function insertPhotos(
  ctx: ModuleContext,
  packId: string,
  photos: ParsedKey["photos"],
): Promise<{ photoBytes: number; problems: string[] }> {
  const problems: string[] = [];
  const rows = await selected(ctx, "taxon", { pack_id: packId });
  const names = new Map(rows.map((row) => [String(row["name"]), String(row["id"])]));
  let photoBytes = 0;
  for (const photo of photos) {
    const taxonId = names.get(photo.taxon);
    if (taxonId === undefined) {
      problems.push(`photo for unknown taxon ${photo.taxon}`);
      continue;
    }
    await inserted(ctx, "reference_photo", {
      taxon_id: taxonId,
      url: photo.url,
      width: photo.width,
      height: photo.height,
      bytes: photo.bytes,
      credit: photo.credit,
      licence: photo.licence,
    });
    photoBytes += photo.bytes;
  }
  return { photoBytes, problems };
}

export type FinalizeJob = {
  pack: { packId: string; packBytes: number };
  input: In<"import_key">;
  counts: { taxaAdded: number; rulesAdded: number; photoBytes: number };
  problems: string[];
};

export async function finalizeImport(
  ctx: ModuleContext,
  job: FinalizeJob,
): Promise<Result<Out<"import_key">>> {
  const { pack, input, counts, problems } = job;
  const packTaxa = await selected(ctx, "taxon", { pack_id: pack.packId });
  const packRules = await selected(ctx, "key_rule", { pack_id: pack.packId });
  const ids = new Set(packTaxa.map((row) => String(row["id"])));
  const allPhotos = await selected(ctx, "reference_photo", {});
  const packPhotos = allPhotos.filter((row) => ids.has(String(row["taxon_id"]))).length;
  await ctx.db.update("key_pack", { id: pack.packId }, {
    taxa: packTaxa.length,
    rules: packRules.length,
    photos: packPhotos,
    bytes: pack.packBytes + input.content.length + counts.photoBytes,
    updated_at: nowIso(),
  });
  const capped = problems.slice(0, 50);
  await inserted(ctx, "licence_record", {
    pack_id: pack.packId,
    op_id: input.opId,
    licence: input.licence,
    attribution: input.attribution,
    source_url: input.sourceUrl ?? "",
    taxa_added: counts.taxaAdded,
    rules_added: counts.rulesAdded,
    problems_json: JSON.stringify(capped),
  });
  return ok({
    packId: pack.packId,
    taxa: counts.taxaAdded,
    rules: counts.rulesAdded,
    problems: capped,
  });
}
