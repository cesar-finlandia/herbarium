import { parseJsonObject } from "./prompts.js";
export type ReasonedAnswer = {
  decided: boolean;
  verdict: string;
  citations: { packId: string; section: string; quote: string }[];
};
export function parseReasonerAnswer(text: string): ReasonedAnswer {
  const answer = parseJsonObject(text);
  const verdict =
    answer !== null && typeof answer["verdict"] === "string"
      ? (answer["verdict"] as string)
      : "";
  const raw =
    answer !== null && Array.isArray(answer["citations"])
      ? (answer["citations"] as {
          packId?: unknown;
          section?: unknown;
          quote?: unknown;
        }[])
      : [];
  const citations = raw
    .filter(
      (c) =>
        typeof c.packId === "string" &&
        typeof c.section === "string" &&
        typeof c.quote === "string",
    )
    .map((c) => ({
      packId: c.packId as string,
      section: c.section as string,
      quote: c.quote as string,
    }));
  const decided = answer !== null && (answer["decision"] === "A" || answer["decision"] === "B");
  return { decided, verdict, citations };
}
