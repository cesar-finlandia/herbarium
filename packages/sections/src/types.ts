// Shared contract types (DPS-SECTIONS WU-1; blueprint §2.4, §5.6).
// `DerivedPalette` and `FontId` are *duplicated* here (structural, tiny) so
// this package never depends on the Studio; a Studio test asserts structural
// equality at compile time (`satisfies`).
export type FontId = "archivo" | "bricolage" | "fraunces" | "inter" | "raleway";

export interface DerivedPalette {
  primary: string;
  accent: string;
  ink: string;
  paper: string;
  surface: string;
  line: string;
  muted: string;
  primaryText: string;
  accentText: string;
  primaryOn: string;
  accentOn: string;
}

export type SectionType =
  | "hero"
  | "valueProps"
  | "howItWorks"
  | "featureGrid"
  | "showcase"
  | "articlesTeaser"
  | "faq"
  | "cta"
  | "statStrip"
  | "textBlock"
  | "videoEmbed"
  | "splitFeature"
  | "productScreens"
  | "pricing";

export interface SectionInstance {
  id: string;
  type: SectionType;
  props: unknown;
}

export interface NavItem {
  label: string;
  href: string;
  /**
   * Link (default) renders a plain nav anchor; button renders the entry
   * as a primary call-to-action (`<a role="button">` so the href target
   * survives without client JS). Absent/unset renders exactly the old link.
   */
  kind?: "link" | "button";
}

export interface FooterDoc {
  columns: { title: string; links: NavItem[] }[];
  legalLinks: NavItem[];
}

export interface LandingDoc {
  version: 1;
  sections: SectionInstance[];
  nav: NavItem[];
  footer: FooterDoc;
}

export interface AssetRef {
  src: string;
  width: number;
  height: number;
  alt: string;
}

export interface RenderCtx {
  assets: Record<string, AssetRef>;
  articles?: { title: string; href: string; blurb: string }[];
  brandName: string;
}
