type RuleName =
  | "required_traits"
  | "admits_one_key"
  | "verdict_cited"
  | "confirmation_present"
  | "provenance_stated";

export const SENTENCES: Record<RuleName, string> = {
  required_traits: "Some traits the key needs have not been recorded yet.",
  admits_one_key: "The traits do not point to one species yet.",
  verdict_cited: "A cloud verdict must cite at least two sections of the key.",
  confirmation_present: "A record is not complete until the botanist confirms it.",
  provenance_stated: "Every record must say which lane and model produced it.",
};
