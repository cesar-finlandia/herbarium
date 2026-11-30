import type { ModuleContext } from "@fp/contract";

export function caller(ctx: ModuleContext): { id: string; name: string } | null {
  const id = ctx.correlation.principalId;
  if (id === undefined || id === null || id === "") return null;
  const configured = ctx.config["principal_name"];
  const name =
    typeof configured === "string" && configured !== "" ? configured : String(id);
  return { id: String(id), name };
}

export function suggestionLine(row: Record<string, unknown>): string {
  const named = row["taxon_name"];
  const name =
    typeof named === "string" && named !== "" ? named : `taxon ${String(row["taxon_id"])}`;
  let traits: { trait?: unknown; value?: unknown }[] = [];
  try {
    const parsed: unknown = JSON.parse(String(row["traits_json"]));
    if (Array.isArray(parsed)) traits = parsed;
  } catch {
    traits = [];
  }
  const words = traits.map(
    (item) => `${String(item.trait ?? "").replace(/[._]/g, " ")} ${String(item.value ?? "")}`,
  );
  const line =
    words.length === 0 ? `Suggested ${name}` : `Suggested ${name}: ${words.join("; ")}`;
  return line.slice(0, 2000);
}

export function eventOf(e: {
  kind: "agent" | "comment" | "suggestion" | "validation" | "confirmation";
  actor: string;
  at: string;
  text: string;
  specimenId: string;
  id: string;
}): {
  id: string;
  who: { kind: typeof e.kind; actor: string; at: string };
  what: { text: string; specimenId: string };
} {
  const { kind, actor, at, text, specimenId, id } = e;
  return { id, who: { kind, actor, at }, what: { text, specimenId } };
}
