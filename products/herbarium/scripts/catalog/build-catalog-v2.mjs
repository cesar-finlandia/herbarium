// Herbarium catalog builder (Task 1). Real, openly licensed sources only:
//   GBIF (names, family, how often a species is recorded in Finland), Wikipedia (text, CC BY-SA 4.0, with its page address),
//   Wikimedia Commons (photographs, CC0 / CC BY / CC BY-SA / public domain only, with the credit line).
// Resumable: a species whose file exists is skipped. Polite: one request at a time, with pauses. Writes nothing into the repository.
//   node build-catalog.mjs [count]
import fs from "node:fs";
import path from "node:path";

const OUT = process.env.OUT ?? "C:/Users/cesar/herbarium-catalog";
const COUNTRY = process.env.COUNTRY ?? "FI";
const PRIORITY_NAMES = (process.env.NAMES ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const COUNT = Number(process.argv[2] ?? 500);
const UA = { "User-Agent": `HerbariumCatalogBuilder/0.1 (hackathon project; ${process.env.CATALOG_CONTACT ?? "contact withheld"})` };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(path.join(OUT, "species"), { recursive: true });
fs.mkdirSync(path.join(OUT, "photos"), { recursive: true });
const log = (m) => {
  const line = `${new Date().toISOString()} ${m}`;
  fs.appendFileSync(path.join(OUT, "build.log"), line + "\n");
  console.log(line);
};

async function getJson(url) {
  for (let attempt = 1; attempt <= 6; attempt += 1) {
    try {
      const response = await fetch(url, { headers: UA });
      const text = await response.text();
      return JSON.parse(text);
    } catch {
      await sleep(4000 * attempt);
    }
  }
  return null;
}

// ---- 1. the species list: vascular plants most recorded in Finland (GBIF)
async function speciesKeys() {
  const url = `https://api.gbif.org/v1/occurrence/search?country=${COUNTRY}&taxonKey=7707728&limit=0&facet=speciesKey&facetLimit=${COUNT * 2}`;
  const data = await getJson(url);
  if (!data) throw new Error("GBIF species list unavailable");
  const ranked = data.facets[0].counts.map((c) => ({ key: Number(c.name), records: c.count }));
  const first = [];
  for (const name of PRIORITY_NAMES) {
    await sleep(150);
    const m = await getJson("https://api.gbif.org/v1/species/match?kingdom=Plantae&rank=SPECIES&name=" + encodeURIComponent(name));
    const key = m?.speciesKey ?? m?.usageKey;
    if (key && m.rank === "SPECIES") first.push({ key: Number(key), records: ranked.find((r) => r.key === Number(key))?.records ?? 0 });
    else log("priority name not matched to a species: " + name);
  }
  const seen = new Set(first.map((f) => f.key));
  return [...first, ...ranked.filter((r) => !seen.has(r.key))];
}

// ---- 2. names and family (GBIF)
async function gbifSpecies(key) {
  await sleep(120);
  const sp = await getJson(`https://api.gbif.org/v1/species/${key}`);
  if (!sp || sp.rank !== "SPECIES" || sp.kingdom !== "Plantae" || !sp.canonicalName || sp.canonicalName.includes("Ã—")) return null;
  await sleep(120);
  const vern = await getJson(`https://api.gbif.org/v1/species/${key}/vernacularNames?limit=200`);
  const names = { fi: [], sv: [], en: [] };
  const map = { fin: "fi", swe: "sv", eng: "en" };
  for (const v of vern?.results ?? []) {
    const lang = map[v.language];
    if (lang && v.vernacularName && !names[lang].includes(v.vernacularName)) names[lang].push(v.vernacularName);
  }
  return {
    gbifKey: key,
    scientificName: sp.canonicalName,
    authority: (sp.authorship ?? "").trim(),
    family: sp.family ?? "",
    genus: sp.genus ?? "",
    commonNames: { fi: names.fi.slice(0, 3), sv: names.sv.slice(0, 3), en: names.en.slice(0, 3) },
    gbifPage: `https://www.gbif.org/species/${key}`,
  };
}

// ---- 3. text (Wikipedia, English and the Finnish article address)
function sectionsOf(extract) {
  const sections = {};
  const parts = extract.split(/\n(?===+ [^=]+ ==+)/);
  sections.intro = parts[0].trim();
  for (const part of parts.slice(1)) {
    const m = /^=+ ([^=]+?) =+\n?([\s\S]*)$/.exec(part);
    if (m) sections[m[1].trim().toLowerCase()] = m[2].trim();
  }
  return sections;
}
async function wikipedia(name) {
  await sleep(1100);
  const url =
    "https://en.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=extracts|info|langlinks&explaintext=1&inprop=url&lllang=fi&lllimit=1&titles=" +
    encodeURIComponent(name);
  const data = await getJson(url);
  const page = data && data.query ? Object.values(data.query.pages)[0] : null;
  if (!page || page.missing !== undefined || !page.extract) return null;
  const fiTitle = page.langlinks?.[0]?.["*"];
  return {
    title: page.title,
    url: page.fullurl,
    fiUrl: fiTitle ? "https://fi.wikipedia.org/wiki/" + encodeURIComponent(fiTitle.replace(/ /g, "_")) : null,
    licence: "CC BY-SA 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    text: page.extract.replace(/[ \t]+/g, " "),
    retrieved: new Date().toISOString().slice(0, 10),
  };
}

// ---- 4. trait rules and facts, each with the exact sentence it came from
function sentences(text) {
  return text.replace(/\n+/g, " ").split(/(?<=[.!?])\s+(?=[A-Z])/).map((s) => s.trim()).filter((s) => s.length > 20 && s.length < 400);
}
const COLOURS = ["white", "yellow", "pink", "purple", "blue", "red", "green", "orange", "violet", "lilac", "cream", "brown"];
const COUNTS = { three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8 };
const MARGINS = ["serrated", "toothed", "lobed", "entire", "pinnate", "palmate", "compound", "needle-like", "linear", "lanceolate", "ovate", "heart-shaped"];
function traitRules(text) {
  const rules = [];
  const sents = sentences(text);
  const find = (re) => {
    for (const s of sents) {
      const m = re.exec(s);
      if (m) return { sentence: s, match: m };
    }
    return null;
  };
  for (const c of COLOURS) {
    const hit = find(new RegExp(`\\b${c}(?:ish)?(?:-\\w+)? (?:petals|flowers|florets|blossoms|tepals|sepals|inflorescences)\\b`, "i"));
    if (hit) { rules.push({ organ: "flower", trait: "colour", value: c, quote: hit.sentence }); break; }
  }
  for (const [word, n] of Object.entries(COUNTS)) {
    const hit = find(new RegExp(`\\b${word} (?:\\w+ )?(?:petals|sepals|tepals|lobes)\\b`, "i"));
    if (hit) { rules.push({ organ: "flower", trait: "petal_count", value: String(n), quote: hit.sentence }); break; }
  }
  for (const m of MARGINS) {
    const hit = find(new RegExp(`\\b${m}\\b[^.]{0,40}\\b(?:leaves|leaf|leaflets|needles)\\b|\\b(?:leaves|leaf|leaflets|needles)\\b[^.]{0,60}\\b${m}\\b`, "i"));
    if (hit) { rules.push({ organ: "leaf", trait: "shape", value: m, quote: hit.sentence }); break; }
  }
  return rules;
}
function facts(text, sections) {
  const out = {};
  const sents = sentences(text);
  const pick = (re) => sents.find((s) => re.test(s)) ?? null;
  out.height = pick(/\b(?:grows?|growing|reach(?:es)?|up to|tall|height)\b[^.]{0,80}\b\d+(?:[.,â€“-]\d+)?\s?(?:cm|m|metres|meters)\b/i);
  out.bloom = pick(/\b(?:flowers?|blooms?|flowering)\b[^.]{0,60}\b(?:January|February|March|April|May|June|July|August|September|October|November|December|spring|summer|autumn|fall|winter)\b/i);
  out.toxicity = pick(/\b(?:poisonous|toxic|toxicity|harmful if|dangerous to)\b/i);
  out.edible = pick(/\b(?:edible|eaten|can be eaten|used (?:as|in) (?:food|tea|cooking))\b/i);
  const habitat = sections["habitat"] ?? sections["distribution and habitat"] ?? sections["distribution"] ?? sections["ecology"] ?? "";
  out.habitat = habitat ? sentences(habitat)[0] ?? null : pick(/\b(?:habitat|grows in|found in|occurs in|native to)\b/i);
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v));
}

// ---- 5. photographs (Wikimedia Commons category of the species, licences filtered)
const OK_LICENCE = /^(CC0|CC BY(?:-SA)? \d\.\d|Public domain|PD\b)/i;
const BAD_LICENCE = /NC|ND|GFDL/i;
const stripHtml = (s) => (s ?? "").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
function organOf(text) {
  const t = text.toLowerCase();
  if (/(flower|blossom|bloom|inflorescence|petal)/.test(t)) return "flower";
  if (/(leaf|leaves|foliage|needle|frond)/.test(t)) return "leaf";
  if (/(fruit|berry|berries|seed|cone|capsule)/.test(t)) return "fruit";
  if (/(bark|trunk)/.test(t)) return "bark";
  if (/(habitat|forest|meadow|field|bog|shore)/.test(t)) return "habitat";
  return "whole_plant";
}
const PHOTO_W = Number(process.env.PHOTO_W ?? (process.env.COUNTRY === 'US' ? 480 : 800));
const PHOTO_N = Number(process.env.PHOTO_N ?? (process.env.COUNTRY === 'US' ? 2 : 4));
async function photos(name, key) {
  await sleep(1100);
  const cat = await getJson(
    "https://commons.wikimedia.org/w/api.php?action=query&format=json&list=categorymembers&cmtype=file&cmlimit=40&cmtitle=" + encodeURIComponent("Category:" + name),
  );
  const members = (cat?.query?.categorymembers ?? []).map((m) => m.title).filter((t) => /\.(jpe?g)$/i.test(t));
  if (members.length === 0) return [];
  await sleep(1100);
  const info = await getJson(
    "https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|extmetadata|size&iiurlwidth=" + PHOTO_W + "&titles=" +
      encodeURIComponent(members.slice(0, 40).join("|")),
  );
  const candidates = [];
  for (const page of Object.values(info?.query?.pages ?? {})) {
    const ii = page.imageinfo?.[0];
    if (!ii || !ii.thumburl) continue;
    const md = ii.extmetadata ?? {};
    const licence = stripHtml(md.LicenseShortName?.value);
    if (!OK_LICENCE.test(licence) || BAD_LICENCE.test(licence)) continue;
    if (ii.width < PHOTO_W) continue;
    const desc = stripHtml(md.ImageDescription?.value) + " " + page.title;
    candidates.push({
      file: page.title,
      organ: organOf(desc),
      artist: stripHtml(md.Artist?.value) || "Unknown author",
      licence,
      licenceUrl: md.LicenseUrl?.value ?? "",
      pageUrl: ii.descriptionurl,
      thumbUrl: ii.thumburl,
    });
  }
  const chosen = [];
  const seenOrgan = new Set();
  for (const c of candidates) if (!seenOrgan.has(c.organ) && chosen.length < PHOTO_N) { chosen.push(c); seenOrgan.add(c.organ); }
  for (const c of candidates) if (!chosen.includes(c) && chosen.length < PHOTO_N) chosen.push(c);
  const dir = path.join(OUT, "photos", String(key));
  fs.mkdirSync(dir, { recursive: true });
  const saved = [];
  for (const [i, c] of chosen.entries()) {
    // The app does not ship photographs: it shows them from Wikimedia Commons when a card is opened.
    // The entry keeps the address, the credit and the licence of each one.
    void i;
    saved.push({
      url: c.thumbUrl,
      commonsFile: c.file,
      organ: c.organ,
      credit: `${c.artist}, ${c.licence}`,
      artist: c.artist,
      licence: c.licence,
      licenceUrl: c.licenceUrl,
      sourcePage: c.pageUrl,
    });
  }
  return saved;
}

// ---- run
const ranked = await speciesKeys();
log(`ranked species keys: ${ranked.length}; target ${COUNT}`);
let done = 0;
let order = 0;
for (const { key, records } of ranked) {
  if (done >= COUNT) break;
  order += 1;
  const file = path.join(OUT, "species", `${key}.json`);
  if (fs.existsSync(file)) {
    let prev = null;
    try {
      prev = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch {
      // A file cut short (the disk was full) is built again.
      fs.rmSync(file);
    }
    if (prev !== null) {
      if (prev.skipped) continue;
      done += 1;
      continue;
    }
  }
  try {
    const base = await gbifSpecies(key);
    if (!base) {
      fs.writeFileSync(file, JSON.stringify({ gbifKey: key, skipped: "not an accepted plant species" }));
      continue;
    }
    const wp = await wikipedia(base.scientificName);
    const sections = wp ? sectionsOf(wp.text) : {};
    const entry = {
      ...base,
      country: COUNTRY, records,
      regionRank: order,
      description: wp
        ? { summary: sections.intro?.slice(0, 1200) ?? "", sections: Object.fromEntries(Object.entries(sections).filter(([k]) => ["description", "habitat", "distribution", "distribution and habitat", "ecology", "uses", "toxicity", "cultivation", "taxonomy"].includes(k)).map(([k, v]) => [k, v.slice(0, 1500)])) }
        : null,
      source: wp ? { name: "Wikipedia", url: wp.url, finnishUrl: wp.fiUrl, licence: wp.licence, licenceUrl: wp.licenceUrl, retrieved: wp.retrieved } : null,
      rules: wp ? traitRules(wp.text) : [],
      facts: wp ? facts(wp.text, sections) : {},
      photos: await photos(base.scientificName, key),
      moreInfo: [
        wp ? { label: "Wikipedia", url: wp.url } : null,
        wp?.fiUrl ? { label: "Wikipedia (Finnish)", url: wp.fiUrl } : null,
        { label: "GBIF", url: base.gbifPage },
        { label: "Finnish Biodiversity Info Facility (laji.fi)", url: "https://laji.fi/en/taxon/search?q=" + encodeURIComponent(base.scientificName) },
      ].filter(Boolean),
    };
    fs.writeFileSync(file, JSON.stringify(entry, null, 1));
    done += 1;
    if (done % 10 === 0) log(`species done: ${done}/${COUNT} (last: ${base.scientificName}; photos ${entry.photos.length}; rules ${entry.rules.length})`);
  } catch (e) {
    log(`error on ${key}: ${String(e).slice(0, 160)}`);
  }
}

// ---- report
const all = fs.readdirSync(path.join(OUT, "species")).map((f) => JSON.parse(fs.readFileSync(path.join(OUT, "species", f), "utf8"))).filter((e) => !e.skipped);
const n = all.length;
const pct = (x) => `${x} (${((100 * x) / n).toFixed(0)}%)`;
const report = [
  `# Catalog build report (${new Date().toISOString()})`,
  `species entries: ${n}`,
  `with a Wikipedia description: ${pct(all.filter((e) => e.description).length)}`,
  `with at least 1 licensed photograph: ${pct(all.filter((e) => e.photos.length >= 1).length)}`,
  `with 3 or more licensed photographs: ${pct(all.filter((e) => e.photos.length >= 3).length)}`,
  `with at least 1 trait rule (with quote): ${pct(all.filter((e) => e.rules.length >= 1).length)}`,
  `with 2 or more trait rules: ${pct(all.filter((e) => e.rules.length >= 2).length)}`,
  `with a Finnish common name: ${pct(all.filter((e) => e.commonNames.fi.length > 0).length)}`,
  `with an English common name: ${pct(all.filter((e) => e.commonNames.en.length > 0).length)}`,
  `with a height / bloom / toxicity fact: ${pct(all.filter((e) => e.facts.height).length)} / ${pct(all.filter((e) => e.facts.bloom).length)} / ${pct(all.filter((e) => e.facts.toxicity).length)}`,
].join("\n");
fs.writeFileSync(path.join(OUT, "report.md"), report + "\n");
log("FINISHED\n" + report);




