// The help content model: help is data, not a string.
// Binds design_documents/pipeline/specs/help-content.spec.md section 2.
// A HelpDoc names the thing (title), opens with the shortest useful answer
// (lead) and then carries at most three sections, a good row, a watch row,
// up to four key rows and one more link. Anything longer than 140 characters
// must carry at least one section, good or watch.
export interface HelpItem {
  /** 1 to 3 words, sentence case, the allowed value: "Passed". Absent on free text and on every item of an ordered section. */
  term?: string;
  /** At most 160 characters, sentence case, one line or one row: "The gate's command exited with `0`." */
  text: string;
}

export interface HelpSection {
  /** 1 to 3 words, sentence case, names the answer's part: "Reading the line". */
  heading: string;
  /** At most 5 items. */
  items: HelpItem[];
  /** True when the steps run in order: the widget renders 1-2-3 markers. */
  ordered?: boolean;
}

export interface HelpDoc {
  /** The aria-label question of the glyph button, 3 or more words: "What is the Name?" */
  subject: string;
  /** 2 to 6 words, sentence case, names the thing: "Release gates". */
  title: string;
  /** The shortest useful answer, at most 140 characters. */
  lead: string;
  /** At most 3 sections. */
  sections?: HelpSection[];
  /** The row for doing the right thing, at most 200 characters. */
  good?: string;
  /** The row for the trap, at most 200 characters. */
  watch?: string;
  /** At most 4 entries; keys render as kbd chips. */
  keys?: { keys: string[]; does: string }[];
  /** One link out; label at most 4 words. */
  more?: { label: string; href: string };
}
