import {
  blankTableState,
  parsePdfRow,
  tryFamilyLine,
  tryGenusLine,
  tryRuleLine,
  trySpeciesLine,
} from "./parse-key-table-steps.js";

export type ParsedTaxon = {
  ref: string;
  rank: "family" | "genus" | "species";
  name: string;
  authority: string;
  commonName: string;
  family: string;
  parentRef: string;
  nativity: string;
  nativityRegion: string;
  status: string;
  statusSource: string;
};

export type ParsedRule = {
  taxonRef: string;
  trait: string;
  value: string;
  unit: string;
  section: string;
  quote: string;
};

export type ParsedPhoto = {
  taxon: string;
  url: string;
  width: number;
  height: number;
  bytes: number;
  credit: string;
  licence: string;
};

export type ParsedKey = {
  taxa: ParsedTaxon[];
  rules: ParsedRule[];
  photos: ParsedPhoto[];
  problems: string[];
};

export type BlankTaxon = {
  ref: string;
  rank: "family" | "genus" | "species";
  name: string;
  family: string;
  parentRef: string;
};

export function splitUnit(value: string): { value: string; unit: string } {
  const m = /^(\d+(?:\.\d+)?(?:-\d+(?:\.\d+)?)?)\s+(mm|cm|m)$/.exec(value);
  if (m?.[1] === undefined || m?.[2] === undefined) return { value, unit: "" };
  return { value: m[1], unit: m[2] };
}

export function blankTaxon(taxon: BlankTaxon): ParsedTaxon {
  return {
    ...taxon,
    authority: "",
    commonName: "",
    nativity: "",
    nativityRegion: "",
    status: "",
    statusSource: "",
  };
}

export function parseKeyTable(text: string): ParsedKey {
  const state = blankTableState();
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = (lines[i] ?? "").trim();
    if (line === "" || line.startsWith("#")) continue;
    const n = i + 1;
    if (tryFamilyLine(state, line, n)) continue;
    if (tryGenusLine(state, line, n)) continue;
    if (trySpeciesLine(state, line, n)) continue;
    if (tryRuleLine(state, line, n)) continue;
    state.problems.push(`line ${n}: not understood`);
  }
  return { taxa: state.taxa, rules: state.rules, photos: [], problems: state.problems };
}

export function parsePdfPage(text: string): ParsedKey {
  const state = blankTableState();
  const lines = text.split("\n");
  const headMatch = /^Page\s+(\d+)\s*$/.exec((lines[0] ?? "").trim());
  const page = headMatch?.[1] ?? "0";
  for (let i = 1; i < lines.length; i++) {
    const line = (lines[i] ?? "").trim();
    if (line === "" || line.startsWith("#")) continue;
    parsePdfRow(state, line, i + 1, page);
  }
  return { taxa: state.taxa, rules: state.rules, photos: [], problems: state.problems };
}
