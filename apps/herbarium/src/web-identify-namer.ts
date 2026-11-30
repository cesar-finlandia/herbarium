// Naming a plant from one photograph (the Identify screen).
// The model (on the device when it can, otherwise Gemini through Firebase AI Logic) says what plant it sees and which traits it sees;
// the catalog then confirms that the plant is known, supplies its details, and the traits the model saw are compared with the
// species' trait rules, each rule with its quote, as the evidence.
import type { AiPort } from "@fp/contract";
import type { CatalogEntry, CatalogIndex, CatalogRule, IndexItem } from "./web-catalog.js";
import { displayName, findByScientificName, loadEntry } from "./web-catalog.js";

export type SeenTrait = { organ: string; trait: string; value: string };
export type Candidate = { scientific: string; common: string; confidence: number };
export type ModelNaming = { scientific: string; common: string; confidence: number; traits: SeenTrait[]; candidates: Candidate[] };
export type Lane = "on_device" | "in_cloud";
export type Evidence = { agree: CatalogRule[]; differ: { rule: CatalogRule; seen: string }[]; unseen: CatalogRule[] };
export type NameResult =
  | {
      status: "ok";
      naming: ModelNaming;
      item: IndexItem | null;
      entry: CatalogEntry | null;
      evidence: Evidence | null;
      lane: Lane;
      model: string;
      ms: number;
      // What went wrong on a lane that did not answer (shown instead of "Not recognized" when it left the check incomplete).
      problems: string[];
      // true: the reference photographs look alike; false: they do not (the name was dropped); null: the check could not run.
      verified: boolean | null;
      reason: string;
      // The catalog's species of the genus the model named, when it named only a genus.
      genus: IndexItem[];
      // How sure the comparison with the catalog photographs was, and the other catalog plants it weighed.
      certainty: "high" | "medium" | "low" | null;
      others: IndexItem[];
    }
  | { status: "none"; lane: Lane; ms: number }
  | { status: "error"; message: string };

export const NAMER_INSTRUCTIONS =
  "You help a botanist name a plant from one photograph.\n" +
  "Answer with one JSON object and nothing else, in this shape:\n" +
  '{"candidates":[{"scientific_name":"<Genus species>","common_name":"<English common name>","confidence":<number from 0 to 1>}],' +
  '"traits":[{"organ":"flower|leaf|fruit|whole_plant","trait":"colour|petal_count|margin|shape|compound|arrangement|type|habit","value":"<value>"}]}\n' +
  "Give up to five different species, the most likely first, and include the garden and ornamental species that look similar. Name a species, not only a genus, even when you are unsure, and give a low confidence when you are unsure. " +
  "List only traits you can see. If the photograph shows no plant, answer " +
  '{"candidates":[],"traits":[]}.';
// A model may wrap the object in a code fence or add a sentence; the first balanced object is taken.
export function parseNaming(text: string): ModelNaming | null {
  const start = text.indexOf("{");
  if (start === -1) return null;
  let depth = 0;
  let end = -1;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === "{") depth += 1;
    if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  if (end === -1) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null) return null;
  const o = raw as Record<string, unknown>;
  const candidates: Candidate[] = [];
  const listed = Array.isArray(o["candidates"]) ? (o["candidates"] as unknown[]) : [];
  for (const entry of listed) {
    if (typeof entry !== "object" || entry === null) continue;
    const c = entry as Record<string, unknown>;
    const name = typeof c["scientific_name"] === "string" ? c["scientific_name"].trim() : "";
    if (name === "") continue;
    candidates.push({
      scientific: name,
      common: typeof c["common_name"] === "string" ? c["common_name"].trim() : "",
      confidence: typeof c["confidence"] === "number" ? Math.max(0, Math.min(1, c["confidence"])) : 0,
    });
  }
  const single = typeof o["scientific_name"] === "string" ? o["scientific_name"].trim() : "";
  if (candidates.length === 0 && single !== "") {
    candidates.push({
      scientific: single,
      common: typeof o["common_name"] === "string" ? o["common_name"].trim() : "",
      confidence: typeof o["confidence"] === "number" ? Math.max(0, Math.min(1, o["confidence"])) : 0,
    });
  }
  const scientific = candidates[0]?.scientific ?? "";
  const common = candidates[0]?.common ?? "";
  const confidence = candidates[0]?.confidence ?? 0;
  const traits: SeenTrait[] = [];
  if (Array.isArray(o["traits"])) {
    for (const t of o["traits"]) {
      if (typeof t !== "object" || t === null) continue;
      const r = t as Record<string, unknown>;
      if (typeof r["organ"] === "string" && typeof r["trait"] === "string" && (typeof r["value"] === "string" || typeof r["value"] === "number")) {
        traits.push({ organ: r["organ"].toLowerCase(), trait: r["trait"].toLowerCase(), value: String(r["value"]).toLowerCase().trim() });
      }
    }
  }
  return { scientific, common, confidence, traits, candidates };
}

const SYNONYMS: Record<string, string> = {
  serrated: "serrate", toothed: "serrate", dentate: "serrate", "saw-toothed": "serrate",
  "needle-like": "linear", needle: "linear", needles: "linear", narrow: "linear", elliptical: "elliptic", oval: "ovate", "egg-shaped": "ovate", "heart-shaped": "cordate",
  violet: "purple", lilac: "purple", cream: "white", "off-white": "white",
  solitary: "solitary", clustered: "cluster", clusters: "cluster", tree: "tree", shrub: "shrub",
};
function norm(value: string): string {
  const v = value.toLowerCase().trim();
  return SYNONYMS[v] ?? v;
}

// The evidence: what the model saw against the species' rules. A trait the model did not report is "unseen", never a mismatch.
export function compareTraits(seen: SeenTrait[], rules: CatalogRule[]): Evidence {
  const evidence: Evidence = { agree: [], differ: [], unseen: [] };
  for (const rule of rules) {
    const hit = seen.find((s) => s.organ === rule.organ && s.trait === rule.trait);
    if (hit === undefined) evidence.unseen.push(rule);
    else if (norm(hit.value) === norm(rule.value)) evidence.agree.push(rule);
    else evidence.differ.push({ rule, seen: hit.value });
  }
  return evidence;
}

export type NamerDeps = {
  ai: AiPort;
  photos: { put(ref: string, bytes: Uint8Array, mime: "image/jpeg" | "image/png"): Promise<void> };
  index: CatalogIndex;
  fetcher: typeof fetch;
  online: () => boolean;
  clock: () => number;
  // Told to the screen while the work goes on ("Asking the cloud model...").
  step?: (text: string) => void;
};

type Asked = { ok: true; text: string; model: string } | { ok: false; message: string };
const LANE_TIMEOUT_MS: Record<Lane, number> = { on_device: 20000, in_cloud: 25000 };

function withTimeout<T>(work: Promise<T>, ms: number, onTimeout: T): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => resolve(onTimeout), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

// A lane that does not answer in time is given up, so the other lane can try (a device that is still fetching its model).
function ask(ai: AiPort, lane: Lane, ref: string): Promise<Asked> {
  const late: Asked = { ok: false, message: lane === "on_device" ? "The model on this device took too long." : "The cloud model took too long." };
  return withTimeout(askOnce(ai, lane, ref), LANE_TIMEOUT_MS[lane], late);
}

async function askOnce(ai: AiPort, lane: Lane, ref: string): Promise<Asked> {
  const result = await ai.call({
    role: `namer@${lane}`,
    instructions: `${NAMER_INSTRUCTIONS}\nPhotograph: photo:${ref}`,
    untrusted: [],
    maxOutputTokens: 400,
  });
  if (result.status === "error") {
    console.warn(`namer ${lane}: ${result.error.userMessage} | ${String((result.error as { operatorDetail?: unknown }).operatorDetail ?? "")}`);
    return { ok: false, message: result.error.userMessage };
  }
  return { ok: true, text: result.value.text, model: result.value.model };
}

// ---- verification against the catalog's own photographs
// A name from a model is a claim. Before it is shown, the person's photograph is set beside up to two reference photographs
// of the named plant and the model is asked whether they show the same species. A "no" removes the name.
const VERIFY_INSTRUCTIONS =
  "You compare plant photographs for a botanist. The first photograph is the plant to identify. The next photographs are reference photographs of {NAME}.\n" +
  "Decide whether the plant in the first photograph is {LEVEL} as the reference plant. Be strict: a different flower colour, flower shape, leaf shape or growth form means false. " +
  "Say true only when the plants clearly look alike.\n" +
  'Answer with one JSON object and nothing else: {"same_species":true|false,"reason":"<one short sentence>"}';

// The first balanced {...} of an answer; a model sometimes adds a stray brace or a sentence around it.
function firstObject(text: string): string | null {
  const start = text.indexOf("{");
  if (start === -1) return null;
  let depth = 0;
  for (let i = start; i < text.length; i += 1) {
    if (text[i] === "{") depth += 1;
    if (text[i] === "}") {
      depth -= 1;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}
export function parseVerdict(text: string): { same: boolean; reason: string } | null {
  const body = firstObject(text);
  if (body === null) return null;
  try {
    const raw = JSON.parse(body) as Record<string, unknown>;
    if (typeof raw["same_species"] !== "boolean") return null;
    return { same: raw["same_species"], reason: typeof raw["reason"] === "string" ? raw["reason"] : "" };
  } catch {
    return null;
  }
}

async function referenceRefs(deps: NamerDeps, entry: CatalogEntry, stamp: number): Promise<string[]> {
  const refs: string[] = [];
  for (const [i, photo] of entry.photos.slice(0, 2).entries()) {
    try {
      const response = await withTimeout(deps.fetcher(photo.url), 15000, null);
      if (response === null || !response.ok) continue;
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.length < 2000) continue;
      const ref = `reference-${stamp}-${i}`;
      await deps.photos.put(ref, bytes, "image/jpeg");
      refs.push(ref);
    } catch {
      // A reference photograph that cannot be fetched is left out.
    }
  }
  return refs;
}

// true or false from the model; null when the check could not run (offline, no reference photograph, no answer).
async function verifyPhoto(deps: NamerDeps, ref: string, item: IndexItem, entry: CatalogEntry, level: "species" | "genus" = "species"): Promise<{ same: boolean | null; reason: string }> {
  if (!deps.online() || entry.photos.length === 0) return { same: null, reason: "" };
  const refs = await referenceRefs(deps, entry, deps.clock());
  if (refs.length === 0) {
    console.warn(`namer verify ${item.s}: no reference photograph could be fetched`);
    return { same: null, reason: "" };
  }
  const name = `${item.s}${item.c[0] === undefined ? "" : ` (${item.c[0]})`}`;
  const lines = [VERIFY_INSTRUCTIONS.replace("{NAME}", name).replace("{LEVEL}", level === "species" ? "the same species" : "in the same genus (it may be another species of that genus)"), `Photograph to identify: photo:${ref}`, ...refs.map((r, i) => `Reference photograph ${i + 1}: photo:${r}`)];
  const answered = await withTimeout(
    deps.ai.call({ role: "verify@in_cloud", instructions: lines.join("\n"), untrusted: [], maxOutputTokens: 200 }).then(
      (result): { text: string } | null => {
        if (result.status === "error") console.warn(`namer verify ${item.s}: ${result.error.userMessage} | ${String((result.error as { operatorDetail?: unknown }).operatorDetail ?? "")}`);
        return result.status === "error" ? null : { text: result.value.text };
      },
      () => null,
    ),
    LANE_TIMEOUT_MS.in_cloud,
    null,
  );
  if (answered === null) return { same: null, reason: "" };
  console.info(`namer verify ${item.s}: ${answered.text.replace(/\s+/g, " ").slice(0, 300)}`);
  const verdict = parseVerdict(answered.text);
  return verdict === null ? { same: null, reason: "" } : { same: verdict.same, reason: verdict.reason };
}

// ---- one comparison among the candidates
// The candidates the catalog has are shown to the model together, each with its reference photographs, and the model says which one
// the photograph is, or none. A separate yes/no per candidate proved too lenient: the model said yes to several different plants.
const CHOOSE_INSTRUCTIONS =
  "You compare plant photographs for a botanist. The first photograph is the plant to identify. After it come reference photographs of candidate species, each labelled with a letter.\n" +
  "Decide which candidate the plant in the first photograph is most likely to be. Judge the structure of the flower (the form and number of the petals, the centre, how the flower sits), the leaves and the growth form. " +
  "Garden plants come in many cultivars, and the reference photographs may show another colour or another form of the same species, so give colour little weight and do not require the photographs to look identical. " +
  "Answer none only when the plant is clearly a different kind of plant from every candidate (another family or growth form).\n" +
  'Answer with one JSON object and nothing else: {"best":"A"|"B"|"C"|"none","certainty":"high"|"medium"|"low","reason":"<one short sentence>"}';

type Verdict = { same: boolean | null; reason: string; certainty?: "high" | "medium" | "low" | null };

export function parseChoice(text: string): { best: string; reason: string; certainty: "high" | "medium" | "low" | null } | null {
  const body = firstObject(text);
  if (body === null) return null;
  try {
    const raw = JSON.parse(body) as Record<string, unknown>;
    if (typeof raw["best"] !== "string") return null;
    const c = raw["certainty"];
    return { best: raw["best"].trim().toUpperCase(), reason: typeof raw["reason"] === "string" ? raw["reason"] : "", certainty: c === "high" || c === "medium" || c === "low" ? c : null };
  } catch {
    return null;
  }
}

async function chooseAmong(deps: NamerDeps, ref: string, found: { item: IndexItem; entry: CatalogEntry }[]): Promise<Verdict[]> {
  const unknown = found.map((): Verdict => ({ same: null, reason: "" }));
  if (found.length === 0 || !deps.online()) return unknown;
  const perCandidate = found.length >= 3 ? 1 : 2; // at most 5 reference photographs besides the person's own (the model port takes 6 images)
  const stamp = deps.clock();
  const lines = [CHOOSE_INSTRUCTIONS, `Photograph to identify: photo:${ref}`];
  const letters: (string | null)[] = [];
  for (const [i, f] of found.entries()) {
    const letter = String.fromCharCode(65 + i);
    const refs = await referenceRefs(deps, { ...f.entry, photos: f.entry.photos.slice(0, perCandidate) }, stamp + i * 7);
    if (refs.length === 0) {
      letters.push(null);
      continue;
    }
    letters.push(letter);
    const name = `${f.item.s}${f.item.c[0] === undefined ? "" : ` (${f.item.c[0]})`}`;
    refs.forEach((r, n) => lines.push(`Candidate ${letter}, ${name}, reference photograph ${n + 1}: photo:${r}`));
  }
  if (letters.every((l) => l === null)) return unknown;
  const answered = await withTimeout(
    deps.ai.call({ role: "verify@in_cloud", instructions: lines.join("\n"), untrusted: [], maxOutputTokens: 200 }).then(
      (result): { text: string } | null => {
        if (result.status === "error") console.warn(`namer choose: ${result.error.userMessage} | ${String((result.error as { operatorDetail?: unknown }).operatorDetail ?? "")}`);
        return result.status === "error" ? null : { text: result.value.text };
      },
      () => null,
    ),
    LANE_TIMEOUT_MS.in_cloud,
    null,
  );
  if (answered === null) return unknown;
  console.info(`namer choose: ${answered.text.replace(/\s+/g, " ").slice(0, 400)}`);
  const choice = parseChoice(answered.text);
  if (choice === null) return unknown;
  // "none" among only some of the candidates proves nothing about the ones that had no reference photograph to compare.
  if (choice.best === "NONE" && letters.some((l) => l === null)) return unknown;
  // A candidate without reference photographs could not be compared: it is neither chosen nor rejected by this answer.
  return found.map((_, i): Verdict => {
    const letter = letters[i];
    if (letter === null || letter === undefined) return { same: null, reason: "" };
    return { same: choice.best === letter, reason: choice.reason, certainty: choice.certainty };
  });
}
// ---- a second look through the whole catalog, in two steps
// The model was asked to name the plant freely; when none of its names matched the photographs, it is given the catalog's own lists:
// first the genera, then the species of the genera it chose. It can only pick what the catalog has, and the picks are compared
// with the catalog photographs like any other candidate.
const GENUS_INSTRUCTIONS =
  "You help a botanist. Below is the list of plant genera that an app knows, one per line. Look at the photograph and choose the four genera of the list that the plant most likely belongs to, " +
  "the most likely first. Choose only names that are in the list. Answer with one JSON object and nothing else: " +
  '{"choices":["<genus from the list>", "..."]}';
const SPECIES_INSTRUCTIONS =
  "You help a botanist. Below is a list of plant species, one scientific name per line. Look at the photograph and choose the five of them that it most likely shows, " +
  "the most likely first. Choose only names that are in the list. Answer with one JSON object and nothing else: " +
  '{"choices":["<name from the list>", "..."]}';

export function parseChoices(text: string): string[] {
  const body = firstObject(text);
  if (body === null) return [];
  try {
    const raw = JSON.parse(body) as { choices?: unknown };
    return Array.isArray(raw.choices) ? raw.choices.filter((c): c is string => typeof c === "string").slice(0, 8) : [];
  } catch {
    return [];
  }
}

async function askList(deps: NamerDeps, ref: string, instructions: string, names: string[], label: string): Promise<string[]> {
  const answered = await withTimeout(
    deps.ai.call({ role: "pick@in_cloud", instructions: `${instructions}\n\nList:\n${names.join("\n")}\n\nPhotograph: photo:${ref}`, untrusted: [], maxOutputTokens: 300 }).then(
      (result): { text: string } | null => {
        if (result.status === "error") console.warn(`namer ${label}: ${result.error.userMessage} | ${String((result.error as { operatorDetail?: unknown }).operatorDetail ?? "")}`);
        return result.status === "error" ? null : { text: result.value.text };
      },
      () => null,
    ),
    LANE_TIMEOUT_MS.in_cloud,
    null,
  );
  if (answered === null) return [];
  console.info(`namer ${label}: ${answered.text.replace(/\s+/g, " ").slice(0, 300)}`);
  return parseChoices(answered.text);
}

async function pickFromCatalog(deps: NamerDeps, ref: string, skip: number[]): Promise<{ candidate: Candidate; item: IndexItem; entry: CatalogEntry }[]> {
  if (!deps.online()) return [];
  const withPhotos = deps.index.species.filter((s) => s.p > 0);
  const genera = [...new Set(withPhotos.map((s) => genusOf(s.s)))].sort();
  const chosenGenera = (await askList(deps, ref, GENUS_INSTRUCTIONS, genera, "pick genus")).map((g) => g.trim().toLowerCase());
  const known = chosenGenera.filter((g) => genera.some((x) => x.toLowerCase() === g));
  if (known.length === 0) return [];
  const species = withPhotos.filter((s) => known.includes(genusOf(s.s).toLowerCase())).slice(0, 150).map((s) => s.s);
  const out: { candidate: Candidate; item: IndexItem; entry: CatalogEntry }[] = [];
  for (const name of await askList(deps, ref, SPECIES_INSTRUCTIONS, species, "pick species")) {
    if (out.length >= 5) break;
    const item = findByScientificName(deps.index, name);
    if (item === null || skip.includes(item.k) || out.some((o) => o.item.k === item.k)) continue;
    const entry = await loadEntry(item.k, deps.fetcher);
    if (entry !== null) out.push({ candidate: { scientific: item.s, common: "", confidence: 0.3 }, item, entry });
  }
  return out;
}
function genusOf(name: string): string {
  return name.trim().split(/\s+/)[0] ?? "";
}

// On the device first when it is ready, otherwise the cloud; the cloud also answers when the device named a plant that the catalog does not have.
export async function nameFromPhoto(deps: NamerDeps, ref: string, prefer: "device" | "cloud"): Promise<NameResult> {
  const started = deps.clock();
  const order: Lane[] = prefer === "cloud" ? ["in_cloud", "on_device"] : ["on_device", "in_cloud"];
  const problems: string[] = [];
  let fallback: NameResult | null = null;
  for (const lane of order) {
    if (lane === "in_cloud" && !deps.online()) {
      problems.push("There is no internet connection, so the cloud check could not run.");
      continue;
    }
    // The cloud model is asked twice at once: its list of look-alikes differs a little between runs, and the union is wider.
    deps.step?.(lane === "in_cloud" ? "Asking the cloud model..." : "Asking the model on this device...");
    // One naming call per photo: the cloud quota of the project is shared by every visitor, and each photo already costs a second call (the comparison).
    const runs = [await ask(deps.ai, lane, ref)];
    const answered = runs.filter((r): r is Extract<Asked, { ok: true }> => r.ok);
    const answer = answered[0];
    const again = answered[1] ?? null;
    if (answer === undefined) {
      const failed = runs.find((r): r is Extract<Asked, { ok: false }> => !r.ok);
      const message = failed === undefined ? "The model did not answer." : failed.message;
      // A browser without the device model is no news: only real failures are reported.
      if (!(lane === "on_device" && /not available/i.test(message))) problems.push(message);
      continue;
    }
    console.info(`namer ${lane} answered: ${answer.text.replace(/\s+/g, " ").slice(0, 600)} [${answer.model}]`);
    const naming = parseNaming(answer.text);
    const second = again !== null && again.ok ? parseNaming(again.text) : null;
    if (naming !== null && second !== null) {
      for (const c of second.candidates) {
        if (!naming.candidates.some((n) => n.scientific.toLowerCase() === c.scientific.toLowerCase())) naming.candidates.push(c);
      }
      naming.candidates.sort((a, b) => b.confidence - a.confidence);
    }
    if (naming === null) {
      problems.push("The model did not answer in a form the app can read.");
      continue;
    }
    if (naming.candidates.length === 0) {
      fallback = { status: "none", lane, ms: deps.clock() - started };
      continue;
    }
    // Each named species that the catalog has is set against the catalog's own photographs; the first one that looks alike wins.
    const found: { candidate: Candidate; item: IndexItem; entry: CatalogEntry }[] = [];
    for (const candidate of naming.candidates) {
      if (found.length >= 5) break;
      const item = findByScientificName(deps.index, candidate.scientific);
      if (item === null || found.some((f) => f.item.k === item.k)) continue;
      const entry = await loadEntry(item.k, deps.fetcher);
      if (entry === null) {
        problems.push("The details of a plant could not be read.");
        continue;
      }
      found.push({ candidate, item, entry });
    }
    if (found.length > 0) deps.step?.("Comparing with the catalog photos...");
    const verdicts = await chooseAmong(deps, ref, found);
    const same = found.map((f, i) => ({ ...f, verdict: verdicts[i] as Verdict }));
    let compared: { item: IndexItem }[] = same;
    let best = same.find((f) => f.verdict.same === true) ?? (same.every((f) => f.verdict.same === null) && (same[0]?.candidate.confidence ?? 0) >= 0.6 ? same[0] : undefined);
    // Nothing matched the model's own names: the model is shown the catalog's list of plants and picks from it, and those are compared too.
    if (best === undefined && lane === "in_cloud") {
      deps.step?.("Looking through the catalog...");
      const wider = await pickFromCatalog(deps, ref, found.map((f) => f.item.k));
      if (wider.length > 0) {
        deps.step?.("Comparing with the catalog photos...");
        const verdicts2 = await chooseAmong(deps, ref, wider);
        const same2 = wider.map((f, i) => ({ ...f, verdict: verdicts2[i] as Verdict }));
        best = same2.find((f) => f.verdict.same === true);
        compared = [...same, ...same2];
      }
    }
    if (best !== undefined) {
      const chosen: ModelNaming = { ...naming, scientific: best.candidate.scientific, common: best.candidate.common, confidence: best.candidate.confidence };
      const evidence = compareTraits(naming.traits, best.entry.rules);
      return { status: "ok", naming: chosen, item: best.item, entry: best.entry, evidence, lane, model: answer.model, ms: deps.clock() - started, problems, verified: best.verdict.same, reason: best.verdict.reason, genus: [], certainty: best.verdict.certainty ?? null, others: compared.map((c) => c.item).filter((i) => i.k !== best.item.k).slice(0, 3) };
    }
    // No species of the catalog matches the photograph. When the genus is known, the catalog's species of that genus are offered,
    // after the genus itself was set against a reference photograph; a species is never picked among them.
    const allUnknown = same.length > 0 && same.every((f) => f.verdict.same === null);
    if (allUnknown) problems.push("The comparison with the catalog photos could not run, so the name was not confirmed.");
    const first = naming.candidates[0] as Candidate;
    const genusName = genusOf(first.scientific);
    const inGenus = deps.index.species.filter((s) => genusOf(s.s).toLowerCase() === genusName.toLowerCase());
    const reasonOf = same.map((f) => f.verdict.reason).find((r) => r !== "") ?? "";
    let genusVerdict: boolean | null = null;
    if (inGenus.length > 0) {
      const reference = inGenus.find((s) => s.p > 0);
      const referenceEntry = reference === undefined ? null : await loadEntry(reference.k, deps.fetcher);
      if (reference !== undefined && referenceEntry !== null) genusVerdict = (await verifyPhoto(deps, ref, reference, referenceEntry, "genus")).same;
    }
    // The genus is offered only when the model's own candidates all name it (or it named only the genus) and the genus check does not say no.
    const agreed = naming.candidates.length >= 2 ? naming.candidates.every((c) => genusOf(c.scientific).toLowerCase() === genusName.toLowerCase()) : !first.scientific.trim().includes(" ");
    const genusOk = inGenus.length > 0 && agreed && genusVerdict !== false;
    fallback = {
      status: "ok", naming: { ...naming, scientific: genusOk ? genusName : first.scientific }, item: null, entry: null, evidence: null, lane, model: answer.model,
      ms: deps.clock() - started, problems, verified: genusOk ? genusVerdict : allUnknown ? null : false, reason: reasonOf, genus: genusOk ? inGenus.slice(0, 12) : [], certainty: null, others: [],
    };
  }
  if (fallback !== null) return { ...fallback, ms: deps.clock() - started, problems: [...problems] } as NameResult;
  return { status: "error", message: problems.length === 0 ? "The photo could not be identified. Try again." : problems.join(" ") };
}

// The name shown: the catalog's English common name (the one the model used when the catalog has it), else the first one.
export function titleOf(result: Extract<NameResult, { status: "ok" }>): string {
  if (result.item === null) return result.naming.scientific;
  const said = result.naming.common.toLowerCase();
  const english = result.entry?.commonNames.en ?? [];
  const match = english.find((name) => name.toLowerCase() === said);
  return match ?? english[0] ?? displayName(result.item);
}
