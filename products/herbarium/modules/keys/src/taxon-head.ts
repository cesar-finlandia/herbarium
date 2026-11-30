import { Rank } from "../../vocab/contract/index.js";

type HeadNames = { name: string; authority?: string; commonName?: string };
type HeadFacts = {
  rank: "species" | "genus" | "family";
  family: string;
  stats: { photoCount: number; hasStatus: boolean };
};

export function taxonHead(
  row: Record<string, unknown>,
  photoCounts: Map<string, number>,
): { id: string; names: HeadNames; facts: HeadFacts } {
  const id = String(row["id"] ?? "");
  const names: HeadNames = { name: String(row["name"] ?? "") };
  if (typeof row["authority"] === "string" && row["authority"] !== "") {
    names.authority = row["authority"];
  }
  if (typeof row["common_name"] === "string" && row["common_name"] !== "") {
    names.commonName = row["common_name"];
  }
  return {
    id,
    names,
    facts: {
      rank: Rank.parse(row["rank"]),
      family: String(row["family"] ?? ""),
      stats: {
        photoCount: photoCounts.get(id) ?? 0,
        hasStatus: row["status"] !== "" && row["status"] !== undefined,
      },
    },
  };
}
