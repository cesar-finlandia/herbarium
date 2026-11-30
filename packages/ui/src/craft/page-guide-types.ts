// The page guide: the "How it works" tutorial that belongs to one page (specs/page-usability.spec.md PU1 to PU3).
// Text fields accept the help markup of the craft kit: **bold**, `code`, [link](https://...), line break.
export interface PageGuideItem {
  /** 1 to 4 words naming the control or value, shown in bold before the text. */
  term?: string;
  text: string;
}

export interface PageGuideSection {
  /** Stable anchor, kebab-case, unique inside the guide. */
  id: string;
  /** Names the panel exactly as the page does. */
  title: string;
  /** What the panel is for, in one or two sentences. */
  body: string;
  /** Every control or value of the panel and what it does. */
  items?: PageGuideItem[];
  /** The healthy reading or the right way to use the panel. */
  good?: string;
  /** The trap. */
  watch?: string;
}

export interface PageGuideStep {
  /** What to do: where to go, what to press, what to type or pick. */
  do: string;
  /** What the person should see when it worked. */
  expect: string;
}

export interface PageGuideUseCase {
  title: string;
  /** The task this walkthrough solves, in one sentence. */
  goal: string;
  /** What must be true before step 1. */
  before?: string;
  steps: PageGuideStep[];
  /** How the person knows the whole task is done. */
  done: string;
}

export interface PageGuide {
  /** The route this guide belongs to, for example "/dashboard/settings". */
  path: string;
  /** The page's name, for example "Settings". */
  page: string;
  /** The shortest useful answer: what the page is for. */
  lead: string;
  /** Who uses the page and when, one to three short paragraphs. */
  overview: string[];
  /** Region id prefixes whose widgets sit at the top of the page (for example "home"): the guide lists each widget's own help, so the two never disagree. */
  widgets?: string[];
  sections: PageGuideSection[];
  useCase: PageGuideUseCase;
}

/** Where a dashboard widget goes (specs/page-usability.spec.md PU4): with the page's main content, in a closed section at its foot, or nowhere. */
export type Placement = "top" | "bottom" | "hidden";
