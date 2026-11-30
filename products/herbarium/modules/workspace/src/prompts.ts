export const TRAIT_HINTS: Record<string, Record<string, string>> = {
  leaf: {
    arrangement: "alternate, opposite, whorled",
    margin: "entire, serrate, lobed",
    shape: "ovate, lanceolate, elliptic, linear, cordate",
    venation: "pinnate, palmate, parallel",
    compound: "simple, pinnate, palmate",
    surface: "smooth, hairy, waxy",
  },
  flower: {
    petal_count: "a whole number",
    colour: "a colour name",
    symmetry: "radial, bilateral",
    arrangement: "solitary, cluster, spike, umbel",
  },
  fruit: {
    type: "berry, capsule, drupe, achene, pod, cone",
    colour: "a colour name",
  },
  stem: {
    surface: "smooth, hairy, woody",
    section: "round, square, ridged",
  },
  bark: {
    texture: "smooth, furrowed, peeling, scaly",
    colour: "a colour name",
  },
  whole_plant: {
    habit: "tree, shrub, herb, vine, grass",
    height: "a number of centimetres",
  },
  habitat: {
    setting: "forest, meadow, wetland, rock, roadside",
    moisture: "dry, moist, wet",
  },
};

export function extractorPrompt(ref: string, organ: string): string {
  const hints = TRAIT_HINTS[organ] ?? {};
  const lines = Object.entries(hints).map(
    ([attribute, values]) => `- ${organ}.${attribute}: ${values}`,
  );
  return (
    "You are reading one photograph of a plant for a field botanist.\n" +
    `Photograph: photo:${ref}\n` +
    `Organ shown: ${organ}.\n` +
    "Report only what can be seen. " +
    "For each trait below give one value taken from the list, " +
    'or the word "unseen".\n' +
    `${lines.join("\n")}\n` +
    'Answer with one JSON object and nothing else: {"traits":[' +
    '{"trait":"<trait name>","value":"<value>"}]}'
  );
}

export function actorPrompt(
  ref: string,
  organ: string,
  trait: string,
  candidateNames: string[],
): string {
  const dot = trait.indexOf(".");
  const traitOrgan = dot === -1 ? organ : trait.slice(0, dot);
  const attribute = dot === -1 ? trait : trait.slice(dot + 1);
  const allowed =
    TRAIT_HINTS[traitOrgan]?.[attribute] ??
    TRAIT_HINTS[organ]?.[attribute] ??
    "any value you can see";
  return (
    "You are re-reading one photograph of a plant " +
    "to decide a single trait.\n" +
    `Photograph: photo:${ref}\n` +
    `Organ shown: ${organ}.\n` +
    `Trait to decide: ${trait}. Allowed values: ${allowed}, ` +
      'or the word "unseen" when this photograph does not show it.\n' +
    `The candidates differ on this trait: ${candidateNames.join(", ")}.\n` +
    "Answer with one JSON object and nothing else: " +
    `{"traits":[{"trait":"${trait}","value":"<value>"}]}`
  );
}

export function reasonerPrompt(
  traits: { trait: string; value: string }[],
  a: { name: string; lines: string[] },
  b: { name: string; lines: string[] },
): string {
  const seen = traits.map((t) => `${t.trait}=${t.value}`).join("; ");
  return (
    "You are checking an identification for a field botanist. " +
    "Use only the key sections given.\n" +
    `Traits seen: ${seen}\n` +
    `Candidate A: ${a.name}\n` +
    "Key sections for A:\n" +
    `${a.lines.join("\n")}\n` +
    `Candidate B: ${b.name}\n` +
    "Key sections for B:\n" +
    `${b.lines.join("\n")}\n` +
    "Decide which candidate the traits support: " +
    "A, B, or undecided when they support both or neither.\n" +
    "Cite at least two different key sections " +
    "(two different section names), also when you are undecided, " +
    "each with its pack id, section and an exact quotation " +
    "from the section.\n" +
    "Answer with one JSON object and nothing else: " +
    '{"decision":"<A, B or undecided>","verdict":"<one sentence>","citations":[' +
    '{"packId":"<id>","section":"<section>","quote":"<quotation>"}]}'
  );
}

export function parseJsonObject(text: string): Record<string, unknown> | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1 || end < start) return null;
  try {
    const parsed: unknown = JSON.parse(text.slice(start, end + 1));
    if (typeof parsed !== "object" || parsed === null) return null;
    if (Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}
