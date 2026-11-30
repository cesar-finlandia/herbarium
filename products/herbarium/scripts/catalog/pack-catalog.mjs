// Packs the species files of one or more catalog builds into the folder the app serves under /catalog. Text only.
//   node pack-catalog.mjs <out-dir> <build-dir> [<build-dir> ...]
// Reads <build>/species/<key>.json, re-derives the trait rules from the stored text (rules.mjs), and writes
//   <out>/index.json and <out>/species/<key>.json
// No photograph is copied. Each photograph keeps the address of its file on Wikimedia Commons (upload.wikimedia.org thumbnail, 500 px),
// with its credit, licence and source page; the app loads it when the plant card is opened.
// A species found in several builds is taken from the first build that has it. Nothing is invented: a species
// without text gets no rules, and a species without photographs gets none.
import fs from "node:fs";
import path from "node:path";
import { photoAddress } from "./photos.mjs";
import { traitRules } from "./rules.mjs";

const [out, ...builds] = process.argv.slice(2);
if (!out || builds.length === 0) {
  console.error("usage: node pack-catalog.mjs <out-dir> <build-dir> [<build-dir> ...]");
  process.exit(2);
}
const MAX_PHOTOS = Number(process.env.MAX_PHOTOS ?? 3);
fs.mkdirSync(path.join(out, "species"), { recursive: true });

const items = new Map();
let withRules = 0;
let totalRules = 0;
let skipped = 0;
for (const build of builds) {
  const dir = path.join(build, "species");
  if (!fs.existsSync(dir)) continue;
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith(".json")) continue;
    const key = Number(name.slice(0, -5));
    if (items.has(key)) continue;
    let entry;
    try {
      entry = JSON.parse(fs.readFileSync(path.join(dir, name), "utf8"));
    } catch {
      console.warn(`skipped ${name}: not readable (a build may still be writing it)`);
      continue;
    }
    if (entry.skipped || typeof entry.scientificName !== "string") {
      skipped += 1;
      continue;
    }
    const summary = entry.description?.summary ?? "";
    const sections = entry.description?.sections ?? {};
    const text = [summary, ...Object.values(sections)].join("\n").replace(/[ \t]+/g, " ");
    entry.rules = text.trim() === "" ? [] : traitRules(text, summary);
    // The builder's "facts" were sentence windows, not facts; the page shows the sections instead.
    entry.facts = entry.recordsInFinland ? { "Records in Finland (GBIF)": String(entry.recordsInFinland) } : {};
    delete entry.finlandRank;
    const kept = [];
    for (const p of entry.photos ?? []) {
      if (kept.length >= MAX_PHOTOS) break;
      const url = photoAddress(p);
      if (url === null) continue;
      kept.push({
        url,
        organ: p.organ,
        credit: p.credit,
        artist: p.artist,
        licence: p.licence,
        licenceUrl: p.licenceUrl,
        sourcePage: p.sourcePage,
      });
    }
    entry.photos = kept;
    fs.writeFileSync(path.join(out, "species", `${key}.json`), JSON.stringify(entry));
    const seen = new Set();
    const commons = [...(entry.commonNames?.en ?? []), ...(entry.commonNames?.fi ?? []), ...(entry.commonNames?.sv ?? [])].filter((n) => {
      const k = n.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    items.set(key, { k: key, s: entry.scientificName, c: commons, f: entry.family ?? "", r: entry.rules.length, p: entry.photos.length });
    if (entry.rules.length > 0) withRules += 1;
    totalRules += entry.rules.length;
  }
}
const species = [...items.values()].sort((a, b) => a.s.localeCompare(b.s));
fs.writeFileSync(path.join(out, "index.json"), JSON.stringify({ version: 1, built: new Date().toISOString().slice(0, 10), species }));
console.log(
  `species ${species.length}; with at least one rule ${withRules}; rules ${totalRules}; with photos ${species.filter((s) => s.p > 0).length}; not plants skipped ${skipped}`,
);
