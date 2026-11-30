// The counting model of the composer: a text measured against per-destination
// budget rules. Binds KB-CMP-01. No React, no browser beyond Intl.Segmenter.
export interface BudgetRule {
  id: string;
  limit: number;
  mode: 'graphemes' | 'words';
  linkWeight: number | null;
}

export interface BudgetResult {
  id: string;
  used: number;
  limit: number;
  remaining: number;
  over: boolean;
}

const LINK_PATTERN = /https?:\/\/\S+/g;

function countGraphemes(text: string): number {
  return [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].length;
}

function countWords(text: string): number {
  if (text.trim() === '') return 0;
  return text.trim().split(/\s+/).length;
}

export function measure(text: string, rule: BudgetRule): BudgetResult {
  let used: number;
  if (rule.mode === 'words') {
    used = countWords(text);
  } else if (rule.linkWeight === null) {
    used = countGraphemes(text);
  } else {
    const links = text.match(LINK_PATTERN) ?? [];
    used = countGraphemes(text.replace(LINK_PATTERN, '')) + rule.linkWeight * links.length;
  }
  return { id: rule.id, used, limit: rule.limit, remaining: rule.limit - used, over: used > rule.limit };
}

export function measureAll(text: string, rules: readonly BudgetRule[]): BudgetResult[] {
  return rules.map((rule) => measure(text, rule));
}
