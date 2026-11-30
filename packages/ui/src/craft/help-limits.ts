// The static limits of design_documents/pipeline/specs/help-content.spec.md
// section 2. checkHelpDoc returns one problem string per violated limit and
// an empty array when the doc is valid. The Workbench help-content test and
// any product authoring help docs run every HelpDoc through this function.
import type { HelpDoc } from "./help-types";

const LEAD_MAX = 140;
const ITEM_TEXT_MAX = 160;
const CALLOUT_MAX = 200;
const SECTIONS_MAX = 3;
const ITEMS_MAX = 5;
const KEYS_MAX = 4;
const TITLE_WORDS_MIN = 2;
const TITLE_WORDS_MAX = 6;
const HEADING_WORDS_MAX = 3;
const TERM_WORDS_MAX = 3;

function words(value: string): number {
  return value.trim().split(/\s+/).filter(Boolean).length;
}

/** Sentence case: starts with an uppercase letter and is not all capitals. */
function isSentenceCase(value: string): boolean {
  const letters = value.replace(/[^A-Za-z\u00c0-\u024f]/g, "");
  if (!letters) return true;
  return /[A-Z\u00c0-\u00de]/.test(letters[0]!) && letters !== letters.toUpperCase();
}

/**
 * A machine identifier (file, folder, key): lowercase identifier or path
 * characters only. Identifiers render as mono code spans, not prose, so the
 * sentence-case rule for natural-language terms does not apply to them.
 */
export function isIdentifierTerm(value: string): boolean {
  return /^[a-z0-9_][a-z0-9_.:/-]*$/.test(value);
}

/**
 * Render **bold** and `code` markers pair up; anything else is author error.
 * A marker soup the renderer cannot pair would read as literal asterisks, so
 * the static check rejects it before it ships.
 */
function hasBalancedMarkers(value: string): boolean {
  const doubles = value.match(/\*\*/g) ?? [];
  if (doubles.length % 2 !== 0) return false;
  const singles = value.replace(/\*\*/g, "").match(/`/g) ?? [];
  return singles.length % 2 === 0;
}

export function checkHelpDoc(doc: HelpDoc): string[] {
  const problems: string[] = [];
  const at = (label: string, message: string) => problems.push(`${label}: ${message}`);

  const subjectWords = words(doc.subject);
  if (!doc.subject.endsWith("?") || subjectWords < 3) {
    at("subject", `must be a question of 3 or more words, got "${doc.subject}"`);
  }

  const titleWords = words(doc.title);
  if (titleWords < TITLE_WORDS_MIN || titleWords > TITLE_WORDS_MAX) {
    at("title", `must be ${TITLE_WORDS_MIN} to ${TITLE_WORDS_MAX} words, got "${doc.title}"`);
  }
  if (!isSentenceCase(doc.title)) {
    at("title", `must be sentence case, got "${doc.title}"`);
  }

  if (doc.lead.length > LEAD_MAX) {
    at("lead", `at most ${LEAD_MAX} characters, got ${doc.lead.length}`);
  }

  const sections = doc.sections ?? [];
  if (sections.length > SECTIONS_MAX) {
    at("sections", `at most ${SECTIONS_MAX} sections, got ${sections.length}`);
  }
  const carriesBody = sections.length > 0 || !!doc.good || !!doc.watch;
  if (!carriesBody && doc.subject.length + doc.title.length + doc.lead.length > LEAD_MAX) {
    at(
      "short entry",
      `subject, title and lead together exceed ${LEAD_MAX} characters, so the entry must carry at least one section, good or watch`,
    );
  }

  sections.forEach((section, index) => {
    const label = `sections[${index}]`;
    const headingWords = words(section.heading);
    if (headingWords < 1 || headingWords > HEADING_WORDS_MAX) {
      at(label, `heading must be 1 to ${HEADING_WORDS_MAX} words, got "${section.heading}"`);
    }
    if (!isSentenceCase(section.heading)) {
      at(label, `heading must be sentence case, got "${section.heading}"`);
    }
    if (section.items.length > ITEMS_MAX) {
      at(label, `at most ${ITEMS_MAX} items, got ${section.items.length}`);
    }
    section.items.forEach((item, itemIndex) => {
      const itemLabel = `${label}.items[${itemIndex}]`;
      if (item.term !== undefined) {
        const termWords = words(item.term);
        if (termWords < 1 || termWords > TERM_WORDS_MAX) {
          at(itemLabel, `term must be 1 to ${TERM_WORDS_MAX} words, got "${item.term}"`);
        }
        if (!isIdentifierTerm(item.term) && !isSentenceCase(item.term)) {
          at(itemLabel, `term must be sentence case, got "${item.term}"`);
        }
      }
      if (section.ordered && item.term !== undefined) {
        at(itemLabel, "items of an ordered section carry no term");
      }
      if (item.text.length > ITEM_TEXT_MAX) {
        at(itemLabel, `text at most ${ITEM_TEXT_MAX} characters, got ${item.text.length}`);
      }
    });
  });

  if (doc.good !== undefined && doc.good.length > CALLOUT_MAX) {
    at("good", `at most ${CALLOUT_MAX} characters, got ${doc.good.length}`);
  }
  if (doc.watch !== undefined && doc.watch.length > CALLOUT_MAX) {
    at("watch", `at most ${CALLOUT_MAX} characters, got ${doc.watch.length}`);
  }

  if (doc.keys !== undefined && doc.keys.length > KEYS_MAX) {
    at("keys", `at most ${KEYS_MAX} entries, got ${doc.keys.length}`);
  }

  const prose: Array<[string, string]> = [
    ["title", doc.title],
    ["lead", doc.lead],
    ...(doc.good ? ([["good", doc.good]] as Array<[string, string]>) : []),
    ...(doc.watch ? ([["watch", doc.watch]] as Array<[string, string]>) : []),
    ...sections.flatMap((section, index) => [
      [`sections[${index}] heading`, section.heading] as [string, string],
      ...section.items.flatMap((item, itemIndex) => [
        ...(item.term
          ? ([[`sections[${index}].items[${itemIndex}] term`, item.term]] as Array<[string, string]>)
          : []),
        [`sections[${index}].items[${itemIndex}] text`, item.text] as [string, string],
      ]),
    ]),
  ];
  prose.forEach(([label, value]) => {
    if (!hasBalancedMarkers(value)) {
      at(label, `unpaired **bold** or \`code\` marker in "${value}"`);
    }
  });

  return problems;
}
