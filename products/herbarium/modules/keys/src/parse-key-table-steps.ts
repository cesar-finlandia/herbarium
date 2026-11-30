import type { ParsedKey, ParsedTaxon } from "./parse-key-table.js";
import { blankTaxon, splitUnit } from "./parse-key-table.js";

export type TableState = {
  family?: string;
  genus?: string;
  currentRef?: string;
  seenSpecies: Set<string>;
  seenFamily: Set<string>;
  seenGenus: Set<string>;
  taxa: ParsedTaxon[];
  rules: ParsedKey["rules"];
  problems: string[];
};

export function blankTableState(): TableState {
  return {
    seenSpecies: new Set<string>(),
    seenFamily: new Set<string>(),
    seenGenus: new Set<string>(),
    taxa: [],
    rules: [],
    problems: [],
  };
}

export function stripAffix(rhs: string, pattern: RegExp): { rest: string; taken: string } {
  const match = pattern.exec(rhs);
  if (match?.[1] === undefined || match.index === undefined) return { rest: rhs, taken: "" };
  return { rest: rhs.slice(0, match.index).trim(), taken: match[1] };
}

export function splitQuoteSection(rhs: string): { rhs: string; quote: string; section: string } {
  const quote = stripAffix(rhs, /"([^"]*)"\s*$/);
  const section = stripAffix(quote.rest, /\[(.*?)\]\s*$/);
  return { rhs: section.rest, quote: quote.taken, section: section.taken };
}

export function tryFamilyLine(state: TableState, line: string, n: number): boolean {
  const match = /^Family:\s*(.*)$/.exec(line);
  if (match?.[1] === undefined) return false;
  const name = match[1].trim();
  if (!/^[A-Z][a-z]+$/.test(name)) {
    state.problems.push(`line ${n}: family name must be one capitalised word`);
    return true;
  }
  state.family = name;
  state.genus = undefined;
  state.currentRef = `f:${name}`;
  state.taxa.push(
    blankTaxon({ ref: state.currentRef, rank: "family", name, family: name, parentRef: "" }),
  );
  return true;
}

export function tryGenusLine(state: TableState, line: string, n: number): boolean {
  const match = /^Genus:\s*(.*)$/.exec(line);
  if (match?.[1] === undefined) return false;
  if (state.family === undefined) {
    state.problems.push(`line ${n}: genus before family`);
    return true;
  }
  const name = match[1].trim();
  state.genus = name;
  state.currentRef = `g:${name}`;
  state.taxa.push(
    blankTaxon({
      ref: state.currentRef,
      rank: "genus",
      name,
      family: state.family,
      parentRef: `f:${state.family}`,
    }),
  );
  return true;
}

export function trySpeciesLine(state: TableState, line: string, n: number): boolean {
  const match = /^Species:\s*(.*)$/.exec(line);
  if (match?.[1] === undefined) return false;
  if (state.genus === undefined || state.family === undefined) {
    state.problems.push(`line ${n}: species before genus`);
    return true;
  }
  const genus = state.genus;
  const family = state.family;
  const [left, ...rest] = match[1].split("|");
  const words = (left ?? "").trim().split(/\s+/).filter((w) => w !== "");
  const [first, second, ...authorityWords] = words;
  if (first === undefined || second === undefined) {
    state.problems.push(`line ${n}: not understood`);
    return true;
  }
  if (first !== genus) {
    state.problems.push(`line ${n}: species does not belong to the genus`);
    return true;
  }
  const name = `${first} ${second}`;
  if (state.seenSpecies.has(name)) {
    state.problems.push(`line ${n}: duplicate species ${name}`);
    return true;
  }
  pushSpeciesTaxon(state, {
    name,
    authority: authorityWords.join(" "),
    commonName: rest.join("|").trim(),
    family,
    genus,
  });
  return true;
}

export function pushSpeciesTaxon(
  state: TableState,
  parts: { name: string; authority: string; commonName: string; family: string; genus: string },
): void {
  state.seenSpecies.add(parts.name);
  state.currentRef = `s:${parts.name}`;
  state.taxa.push({
    ref: state.currentRef,
    rank: "species",
    name: parts.name,
    authority: parts.authority,
    commonName: parts.commonName,
    family: parts.family,
    parentRef: `g:${parts.genus}`,
    nativity: "",
    nativityRegion: "",
    status: "",
    statusSource: "",
  });
}

export function tryRuleLine(state: TableState, line: string, n: number): boolean {
  const match = /^([a-z_]+\.[a-z_]+)\s*=\s*(.+)$/.exec(line);
  if (match?.[1] === undefined || match?.[2] === undefined) return false;
  const parts = splitQuoteSection(match[2].trim());
  if (parts.section === "") {
    state.problems.push(`line ${n}: rule has no section`);
    return true;
  }
  if (state.currentRef === undefined) {
    state.problems.push(`line ${n}: rule before any taxon`);
    return true;
  }
  const split = splitUnit(parts.rhs);
  state.rules.push({
    taxonRef: state.currentRef,
    trait: match[1],
    value: split.value,
    unit: split.unit,
    section: parts.section,
    quote: parts.quote,
  });
  return true;
}

export function parsePdfRow(state: TableState, line: string, n: number, page: string): void {
  const fields = line.split("|");
  if (fields.length !== 5) {
    state.problems.push(`line ${n}: row needs five fields`);
    return;
  }
  const cells = fields.map((f) => (f ?? "").trim());
  const [familyName, speciesName, authority, commonName, traitsPart] = cells;
  const rowComplete =
    familyName !== undefined &&
    speciesName !== undefined &&
    authority !== undefined &&
    commonName !== undefined &&
    traitsPart !== undefined;
  if (!rowComplete) {
    state.problems.push(`line ${n}: row needs five fields`);
    return;
  }
  const genusName = speciesName.split(/\s+/)[0] ?? "";
  ensurePdfFamily(state, familyName);
  ensurePdfGenus(state, familyName, genusName);
  state.taxa.push({
    ref: `s:${speciesName}`,
    rank: "species",
    name: speciesName,
    authority,
    commonName,
    family: familyName,
    parentRef: `g:${genusName}`,
    nativity: "",
    nativityRegion: "",
    status: "",
    statusSource: "",
  });
  parsePdfTraits(state, { traitsPart, speciesName, page, line });
}

export function ensurePdfFamily(state: TableState, familyName: string): void {
  if (state.seenFamily.has(familyName)) return;
  state.seenFamily.add(familyName);
  state.taxa.push(
    blankTaxon({
      ref: `f:${familyName}`,
      rank: "family",
      name: familyName,
      family: familyName,
      parentRef: "",
    }),
  );
}

export function ensurePdfGenus(state: TableState, familyName: string, genusName: string): void {
  if (state.seenGenus.has(genusName)) return;
  state.seenGenus.add(genusName);
  state.taxa.push(
    blankTaxon({
      ref: `g:${genusName}`,
      rank: "genus",
      name: genusName,
      family: familyName,
      parentRef: `f:${familyName}`,
    }),
  );
}

export function parsePdfTraits(
  state: TableState,
  row: { traitsPart: string; speciesName: string; page: string; line: string },
): void {
  for (const pair of row.traitsPart.split(";")) {
    const cut = pair.indexOf("=");
    if (cut < 0) continue;
    const split = splitUnit(pair.slice(cut + 1).trim());
    state.rules.push({
      taxonRef: `s:${row.speciesName}`,
      trait: pair.slice(0, cut).trim(),
      value: split.value,
      unit: split.unit,
      section: `p${row.page}`,
      quote: row.line,
    });
  }
}
