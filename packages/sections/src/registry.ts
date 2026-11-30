// Closed section registry (DPS-SECTIONS WU-1/WU-4): schema + Component +
// label + neutral defaults for every SECTION_TYPES entry. `defaults()` copy
// is placeholder text ("…" / "goes here") — never a claim, so the
// unbacked-claims policy holds for generated drafts too.
import type { ReactElement } from "react";
import type { ZodTypeAny } from "zod";
import { SECTION_PROPS_SCHEMAS } from "./schemas.js";
import type { SectionProps } from "./schemas.js";
import {
  ArticlesTeaserSection,
  CtaSection,
  FaqSection,
  FeatureGridSection,
  HeroSection,
  HowItWorksSection,
  PricingSection,
  ProductScreensSection,
  ShowcaseSection,
  SplitFeatureSection,
  StatStripSection,
  TextBlockSection,
  ValuePropsSection,
  VideoEmbedSection,
} from "./sections.js";
import type { RenderCtx, SectionType } from "./types.js";

export interface RegistryEntry {
  schema: ZodTypeAny;
  Component: (p: { props: any; ctx: RenderCtx }) => ReactElement;
  label: string;
  defaults: () => unknown;
}

function entry<T extends SectionType>(
  type: T,
  label: string,
  Component: (p: { props: SectionProps<T>; ctx: RenderCtx }) => ReactElement,
  defaults: () => SectionProps<T>,
): RegistryEntry {
  return {
    schema: SECTION_PROPS_SCHEMAS[type],
    Component: Component as unknown as RegistryEntry["Component"],
    label,
    defaults,
  };
}

export const SECTION_REGISTRY: Record<SectionType, RegistryEntry> = {
  hero: entry("hero", "Hero", HeroSection, () => ({
    headline: "Headline goes here",
    sub: "One or two sentences that say what this product does, in plain words.",
    primaryCta: { label: "Try it", href: "/tools" },
    secondaryCta: { label: "Learn more", href: "/about" },
    imageSlot: "hero",
    variant: "split",
  })),
  valueProps: entry("valueProps", "Value props", ValuePropsSection, () => ({
    title: "Why it helps",
    items: [
      { title: "First reason", body: "One sentence of plain explanation." },
      { title: "Second reason", body: "One sentence of plain explanation." },
      { title: "Third reason", body: "One sentence of plain explanation." },
    ],
  })),
  howItWorks: entry("howItWorks", "How it works", HowItWorksSection, () => ({
    title: "How it works",
    steps: [
      { title: "First step", body: "What the visitor does first." },
      { title: "Second step", body: "What happens next." },
      { title: "Third step", body: "What the visitor walks away with." },
    ],
  })),
  featureGrid: entry("featureGrid", "Feature grid", FeatureGridSection, () => ({
    title: "What you get",
    items: [
      { title: "First feature", body: "One sentence of plain explanation." },
      { title: "Second feature", body: "One sentence of plain explanation." },
    ],
  })),
  showcase: entry("showcase", "Showcase", ShowcaseSection, () => ({
    title: "Things to try",
    entries: [
      {
        label: "First pick",
        blurb: "One sentence saying what it is.",
        href: "/tools",
        imageSlot: "tools",
      },
    ],
  })),
  articlesTeaser: entry("articlesTeaser", "Articles teaser", ArticlesTeaserSection, () => ({
    title: "From the library",
    count: 3,
    href: "/library",
  })),
  faq: entry("faq", "FAQ", FaqSection, () => ({
    title: "Questions, answered",
    items: [
      { q: "First question?", a: "A short, honest answer." },
      { q: "Second question?", a: "A short, honest answer." },
    ],
  })),
  cta: entry("cta", "Call to action", CtaSection, () => ({
    headline: "Ready when you are",
    body: "One sentence saying what happens next.",
    button: { label: "Start", href: "/tools" },
  })),
  statStrip: entry("statStrip", "Statistics strip", StatStripSection, () => ({
    items: [
      {
        value: "0",
        label: "Metric you will measure",
        sourceNote: "Replace with a measured value and its source before publishing.",
      },
      {
        value: "0",
        label: "Second metric to measure",
        sourceNote: "Replace with a measured value and its source before publishing.",
      },
    ],
  })),
  textBlock: entry("textBlock", "Text block", TextBlockSection, () => ({
    title: "About this page",
    paragraphs: ["First paragraph of plain explanatory copy."],
  })),
  videoEmbed: entry(
    "videoEmbed",
    "Video embed",
    VideoEmbedSection,
    () => ({
      title: "Watch how it works",
      posterSlot: "poster",
      pendingLabel: "Marketing video coming soon",
    }),
  ),
  splitFeature: entry(
    "splitFeature",
    "Split feature",
    SplitFeatureSection,
    () => ({
      title: "One thing, well explained",
      body: "Two or three sentences saying what this part of the product does.",
      imageSlot: "feature-main",
      imageSide: "right",
      imageAlt: "Product illustration placeholder.",
    }),
  ),
  productScreens: entry(
    "productScreens",
    "Product screens",
    ProductScreensSection,
    () => ({
      title: "See it in use",
      screens: [
        { label: "First screen", caption: "What the visitor sees first.", imageSlot: "screen-1" },
        { label: "Second screen", caption: "What the visitor sees next.", imageSlot: "screen-2" },
      ],
    }),
  ),
  pricing: entry(
    "pricing",
    "Pricing",
    PricingSection,
    () => ({
      title: "One simple price",
      plans: [
        {
          name: "Plan",
          price: "Free",
          summary: "What this plan includes.",
          features: ["First included thing.", "Second included thing.", "Third included thing."],
          cta: { label: "Start", href: "/tools" },
        },
      ],
    }),
  ),
};
