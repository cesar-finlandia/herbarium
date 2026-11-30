// Trait rules from the text of a description, in the vocabulary the photo reader uses (workspace prompts.ts TRAIT_HINTS):
//   leaf.margin: entire, serrate, lobed       leaf.shape: ovate, lanceolate, elliptic, linear, cordate
//   leaf.compound: simple, pinnate, palmate   leaf.arrangement: alternate, opposite, whorled
//   flower.colour: a colour name              flower.petal_count: a whole number
//   flower.arrangement: solitary, cluster, spike, umbel
//   fruit.type: berry, capsule, drupe, achene, pod, cone     whole_plant.habit: tree, shrub, herb, vine, grass
// Every rule keeps the exact words of its source (a window of the sentence), never a paraphrase.
export function sentences(text) {
  return text.replace(/\n+/g, " ").split(/(?<=[.!?])\s+(?=[A-Z])/).map((s) => s.trim()).filter((s) => s.length > 15 && s.length < 600);
}
// a window of at most 150 characters around the match, cut at word boundaries, with no double quote inside
export function windowOf(sentence, index, length) {
  let start = Math.max(0, index - 55);
  let end = Math.min(sentence.length, index + length + 70);
  if (start > 0) { const s = sentence.indexOf(" ", start); if (s !== -1 && s < index) start = s + 1; }
  if (end < sentence.length) { const e = sentence.lastIndexOf(" ", end); if (e > index + length) end = e; }
  return sentence.slice(start, end).replace(/"/g, "'").trim();
}
const COLOURS = ["white", "yellow", "pink", "purple", "blue", "red", "orange", "violet", "lilac", "green", "cream", "brown"];
const COUNTS = { three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, ten: 10, twelve: 12 };
const MARGIN = [["serrate", /\b(serrated|serrate|toothed|dentate|saw-?toothed)\b/i], ["lobed", /\b(lobed|deeply lobed|lobes)\b/i], ["entire", /\b(entire|smooth-edged|smooth margins?)\b/i]];
const SHAPE = [["lanceolate", /\blanceolate\b/i], ["ovate", /\b(ovate|egg-shaped|oval)\b/i], ["elliptic", /\b(elliptic|elliptical)\b/i], ["cordate", /\b(cordate|heart-shaped)\b/i], ["linear", /\b(linear|needle-like|needle-shaped|narrow(?:ly)? (?:linear|strap)|grass-like)\b/i]];
const COMPOUND = [["pinnate", /\b(pinnate(?:ly)?(?: compound)?|bipinnate)\b/i], ["palmate", /\b(palmate(?:ly)?(?: compound| lobed)?|palmately)\b/i], ["simple", /\bsimple leaves\b|\bleaves (?:are )?simple\b/i]];
const ARRANGE = [["opposite", /\b(opposite|oppositely)\b/i], ["alternate", /\b(alternate|alternately|spirally arranged)\b/i], ["whorled", /\bwhorled|in whorls\b/i]];
const INFL = [["solitary", /\bsolitary (?:flowers?|blooms?)|flowers? (?:are |is )?solitary\b/i], ["umbel", /\bumbels?\b/i], ["spike", /\bspikes?\b/i], ["cluster", /\b(clusters?|corymbs?|panicles?|racemes?|catkins?)\b/i]];
const FRUIT = [["berry", /\bberr(?:y|ies)\b/i], ["capsule", /\bcapsules?\b/i], ["drupe", /\bdrupes?\b/i], ["achene", /\bachenes?\b/i], ["pod", /\b(pods?|legumes?)\b/i], ["cone", /\bcones?\b/i]];
const HABIT = [["tree", /\b(?:is|are) (?:an? |the )?(?:[a-z-]+ ){0,4}(?:tree|trees)\b/i], ["shrub", /\b(?:is|are) (?:an? |the )?(?:[a-z-]+ ){0,4}(?:shrub|shrubs|subshrub)\b/i], ["vine", /\b(?:is|are) (?:an? |the )?(?:[a-z-]+ ){0,4}(?:vine|climber|liana)\b/i], ["grass", /\b(?:is|are) (?:an? |the )?(?:[a-z-]+ ){0,4}(?:grass|sedge|rush)\b/i], ["herb", /\b(?:is|are) (?:an? |the )?(?:[a-z-]+ ){0,4}(?:herb|herbs|forb|wildflower|herbaceous)\b/i]];
export function traitRules(text, intro = "") {
  const rules = [];
  const all = sentences(text);
  const leafSents = all.filter((s) => /\b(leaf|leaves|leaflets?|needles?|fronds?|blades?|foliage)\b/i.test(s));
  const flowerSents = all.filter((s) => /\b(flowers?|petals?|sepals?|tepals?|blooms?|inflorescence|florets?|corolla)\b/i.test(s));
  const fruitSents = all.filter((s) => /\b(fruits?|berr(?:y|ies)|seeds?|capsules?|pods?|cones?)\b/i.test(s));
  const add = (organ, trait, value, sentence, m) => {
    if (rules.some((r) => r.organ === organ && r.trait === trait)) return;
    rules.push({ organ, trait, value, quote: windowOf(sentence, m.index, m[0].length) });
  };
  const first = (sents, re) => { for (const s of sents) { const m = re.exec(s); if (m) return { s, m }; } return null; };
  for (const c of COLOURS) {
    const hit = first(flowerSents, new RegExp(`\\b${c}(?:ish)?(?:-\\w+)? (?:\\w+ )?(?:petals|flowers|florets|blossoms|tepals|sepals|inflorescences|blooms|corollas)\\b`, "i"))
      ?? first(flowerSents, new RegExp(`\\b(?:flowers?|petals?|sepals?|blooms?) (?:are|is|vary|ranging)? ?(?:[a-z-]+ ){0,3}${c}\\b`, "i"));
    if (hit) { add("flower", "colour", c, hit.s, hit.m); break; }
  }
  for (const [word, n] of Object.entries(COUNTS)) {
    const hit = first(flowerSents, new RegExp(`\\b${word} (?:\\w+ )?(?:petals|sepals|tepals|petal-like)\\b`, "i"));
    if (hit) { add("flower", "petal_count", String(n), hit.s, hit.m); break; }
  }
  const digits = first(flowerSents, /\b(\d{1,2}) (?:[a-z]+ )?(?:petals|sepals|tepals)\b/i);
  if (digits) add("flower", "petal_count", digits.m[1], digits.s, digits.m);
  for (const [v, re] of MARGIN) { const h = first(leafSents, re); if (h) { add("leaf", "margin", v, h.s, h.m); break; } }
  for (const [v, re] of SHAPE) { const h = first(leafSents, re); if (h) { add("leaf", "shape", v, h.s, h.m); break; } }
  for (const [v, re] of COMPOUND) { const h = first(leafSents, re); if (h) { add("leaf", "compound", v, h.s, h.m); break; } }
  for (const [v, re] of ARRANGE) { const h = first(leafSents, re); if (h) { add("leaf", "arrangement", v, h.s, h.m); break; } }
  for (const [v, re] of INFL) { const h = first(flowerSents, re); if (h) { add("flower", "arrangement", v, h.s, h.m); break; } }
  for (const [v, re] of FRUIT) { const h = first(fruitSents, re); if (h) { add("fruit", "type", v, h.s, h.m); break; } }
  const lead = sentences(intro || text).slice(0, 4);
  for (const [v, re] of HABIT) { const h = first(lead, re); if (h) { add("whole_plant", "habit", v, h.s, h.m); break; } }
  return rules;
}

