import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { loadKeyIndex } from "./key-index.js";
import { normalise } from "./matching.js";
import type { In, Out } from "./types.js";

type Citation = { packId: string; section: string; quote: string };

function sectionKey(citation: Citation): string {
  return `${citation.packId}:${citation.section}`;
}

function quoted(entry: { trait: string; value: string; quote: string }): string {
  if (entry.quote === "") return `${entry.trait} = ${entry.value}`;
  return entry.quote;
}

export async function verifyCitation(
  ctx: ModuleContext,
  input: In<"verify_citation">,
): Promise<Result<Out<"verify_citation">>> {
  const failures: string[] = [];
  if (input.claim.trim() === "") failures.push("claim is empty");
  if (new Set(input.citations.map(sectionKey)).size < 2) {
    failures.push("needs at least two key sections");
  }
  const packIds = [...new Set(input.citations.map((citation) => citation.packId))];
  const loaded = await loadKeyIndex(ctx, packIds);
  if (loaded.status === "error") return loaded;
  const entries = [...loaded.value.rules.values()].flat();
  for (const citation of input.citations) {
    const inSection = entries.filter(
      (entry) => entry.packId === citation.packId && entry.section === citation.section,
    );
    if (inSection.length === 0) {
      failures.push(`${citation.packId}:${citation.section}: section not found`);
      continue;
    }
    const want = normalise(citation.quote);
    const found = want !== "" && inSection.some((entry) => normalise(quoted(entry)).includes(want));
    if (!found) failures.push(`${citation.packId}:${citation.section}: quote not in section`);
  }
  return { status: "ok", value: { ok: failures.length === 0, failures: failures.slice(0, 50) } };
}
