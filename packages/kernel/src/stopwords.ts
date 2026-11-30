// @fp/kernel stopwords — the single shared stop-word list.
//
// DP-LL-CONTENT WU-C6 (AM-4, LLC-06): relocated byte-for-byte from
// packages/ui/src/agent/planner.ts so the build-time search index (@fp/content) and the
// query-time tokeniser use the same function over the same list. Copying it would let the
// two drift and silently break LLC-06. It is a Set; membership is tested with .has().
export const STOP_WORDS: ReadonlySet<string> = new Set([
  "the", "a", "an", "and", "or", "to", "for", "of", "in", "on", "at", "my", "me", "i",
  "please", "can", "you", "with", "this", "that", "it", "is", "are", "do", "does", "run",
  "show", "get", "give", "want", "need", "would", "like", "all",
]);
