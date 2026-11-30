// Zod schemas for the closed section list (DPS-SECTIONS WU-1, §3 table).
// Every string has a limit; every href rejects `javascript:` (and any other
// non-http(s)/internal target). Internal hrefs are checked against the route
// inventory by DPS-ROUTES, not here.
import { z } from "zod";
import type { LandingDoc, SectionType } from "./types.js";

export const SECTION_TYPES = [
  "hero",
  "valueProps",
  "howItWorks",
  "featureGrid",
  "showcase",
  "articlesTeaser",
  "faq",
  "cta",
  "statStrip",
  "textBlock",
  "videoEmbed",
  "splitFeature",
  "productScreens",
  "pricing",
] as const;

export const SectionTypeSchema = z.enum(SECTION_TYPES);

const SlotSchema = z.string().regex(/^[a-z][a-z0-9-]{1,20}$/);

const HrefSchema = z
  .string()
  .regex(
    /^(\/[A-Za-z0-9/_#?=&.-]*|https:\/\/[^\s]+)$/,
    "href must be an internal path or an https URL",
  );

const CtaSchema = z.object({
  label: z.string().min(1).max(40),
  href: HrefSchema,
});

const HeroPropsSchema = z.object({
  headline: z.string().min(1).max(70),
  sub: z.string().min(1).max(200),
  primaryCta: CtaSchema,
  secondaryCta: CtaSchema.optional(),
  imageSlot: SlotSchema.optional(),
  variant: z.enum(["split", "centered", "stacked"]).default("split"),
  proof: z.string().min(1).max(80).optional(),
  imageAlt: z.string().min(1).max(120).optional(),
});

const ValuePropsSchema = z.object({
  title: z.string().min(1).max(80),
  items: z
    .array(
      z.object({
        title: z.string().min(1).max(40),
        body: z.string().min(1).max(140),
      }),
    )
    .min(3)
    .max(4),
});

const HowItWorksSchema = z.object({
  title: z.string().min(1).max(80),
  steps: z
    .array(
      z.object({
        title: z.string().min(1).max(60),
        body: z.string().min(1).max(200),
      }),
    )
    .min(3)
    .max(5),
});

const FeatureGridSchema = z.object({
  title: z.string().min(1).max(80),
  items: z
    .array(
      z.object({
        title: z.string().min(1).max(60),
        body: z.string().min(1).max(200),
        href: HrefSchema.optional(),
      }),
    )
    .min(2)
    .max(6),
});

const ShowcaseSchema = z.object({
  title: z.string().min(1).max(80),
  entries: z
    .array(
      z.object({
        label: z.string().min(1).max(40),
        blurb: z.string().min(1).max(200),
        href: HrefSchema,
        imageSlot: SlotSchema.optional(),
      }),
    )
    .min(1)
    .max(4),
});

const ArticlesTeaserSchema = z.object({
  title: z.string().min(1).max(80),
  count: z.number().int().min(1).max(6),
  href: HrefSchema,
});

const FaqSchema = z.object({
  title: z.string().min(1).max(80),
  items: z
    .array(
      z.object({
        q: z.string().min(1).max(120),
        a: z.string().min(1).max(600),
      }),
    )
    .min(2)
    .max(8),
});

const CtaPropsSchema = z.object({
  headline: z.string().min(1).max(80),
  body: z.string().min(1).max(200).optional(),
  button: CtaSchema,
});

const StatStripSchema = z.object({
  items: z
    .array(
      z.object({
        value: z.string().min(1).max(20),
        label: z.string().min(1).max(60),
        // Required by the unbacked-claims policy: every figure cites a source.
        sourceNote: z.string().min(1).max(120),
      }),
    )
    .min(2)
    .max(4),
});

const TextBlockSchema = z.object({
  title: z.string().min(1).max(80).optional(),
  paragraphs: z.array(z.string().min(1).max(2000)).min(1).max(4),
});

export const VIDEO_PENDING_DEFAULT = "Marketing video coming soon";

const VideoEmbedSchema = z.object({
  title: z.string().min(1).max(80),
  caption: z.string().min(1).max(160).optional(),
  youtubeId: z
    .string()
    .regex(/^[A-Za-z0-9_-]{11}$/)
    .optional(),
  posterSlot: SlotSchema,
  pendingLabel: z.string().min(1).max(60).default(VIDEO_PENDING_DEFAULT),
});

const SplitFeatureSchema = z.object({
  title: z.string().min(1).max(70),
  body: z.string().min(1).max(320),
  bullets: z.array(z.string().min(1).max(80)).min(1).max(3).optional(),
  cta: CtaSchema.optional(),
  imageSlot: SlotSchema,
  imageSide: z.enum(["left", "right"]),
  imageAlt: z.string().min(1).max(120),
});

const ProductScreensSchema = z.object({
  title: z.string().min(1).max(80),
  sub: z.string().min(1).max(200).optional(),
  screens: z
    .array(
      z.object({
        label: z.string().min(1).max(40),
        caption: z.string().min(1).max(140),
        imageSlot: SlotSchema,
      }),
    )
    .min(2)
    .max(4),
});

const PricingSchema = z.object({
  title: z.string().min(1).max(80),
  sub: z.string().min(1).max(200).optional(),
  plans: z
    .array(
      z.object({
        name: z.string().min(1).max(30),
        price: z.string().min(1).max(20),
        period: z.string().min(1).max(20).optional(),
        summary: z.string().min(1).max(120),
        features: z.array(z.string().min(1).max(80)).min(3).max(6),
        cta: CtaSchema,
        highlighted: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(3),
  note: z.string().min(1).max(160).optional(),
});

export const SECTION_PROPS_SCHEMAS = {
  hero: HeroPropsSchema,
  valueProps: ValuePropsSchema,
  howItWorks: HowItWorksSchema,
  featureGrid: FeatureGridSchema,
  showcase: ShowcaseSchema,
  articlesTeaser: ArticlesTeaserSchema,
  faq: FaqSchema,
  cta: CtaPropsSchema,
  statStrip: StatStripSchema,
  textBlock: TextBlockSchema,
  videoEmbed: VideoEmbedSchema,
  splitFeature: SplitFeatureSchema,
  productScreens: ProductScreensSchema,
  pricing: PricingSchema,
} as const;

const NavItemSchema = z.object({
  label: z.string().min(1).max(40),
  href: HrefSchema,
  kind: z.enum(["link", "button"]).optional(),
});

export const SectionIdSchema = z.string().min(1).max(40);

export const SectionInstanceSchema = z.discriminatedUnion("type", [
  z.object({ id: SectionIdSchema, type: z.literal("hero"), props: SECTION_PROPS_SCHEMAS.hero }),
  z.object({ id: SectionIdSchema, type: z.literal("valueProps"), props: SECTION_PROPS_SCHEMAS.valueProps }),
  z.object({ id: SectionIdSchema, type: z.literal("howItWorks"), props: SECTION_PROPS_SCHEMAS.howItWorks }),
  z.object({ id: SectionIdSchema, type: z.literal("featureGrid"), props: SECTION_PROPS_SCHEMAS.featureGrid }),
  z.object({ id: SectionIdSchema, type: z.literal("showcase"), props: SECTION_PROPS_SCHEMAS.showcase }),
  z.object({
    id: SectionIdSchema,
    type: z.literal("articlesTeaser"),
    props: SECTION_PROPS_SCHEMAS.articlesTeaser,
  }),
  z.object({ id: SectionIdSchema, type: z.literal("faq"), props: SECTION_PROPS_SCHEMAS.faq }),
  z.object({ id: SectionIdSchema, type: z.literal("cta"), props: SECTION_PROPS_SCHEMAS.cta }),
  z.object({ id: SectionIdSchema, type: z.literal("statStrip"), props: SECTION_PROPS_SCHEMAS.statStrip }),
  z.object({ id: SectionIdSchema, type: z.literal("textBlock"), props: SECTION_PROPS_SCHEMAS.textBlock }),
  z.object({ id: SectionIdSchema, type: z.literal("videoEmbed"), props: SECTION_PROPS_SCHEMAS.videoEmbed }),
  z.object({
    id: SectionIdSchema,
    type: z.literal("splitFeature"),
    props: SECTION_PROPS_SCHEMAS.splitFeature,
  }),
  z.object({
    id: SectionIdSchema,
    type: z.literal("productScreens"),
    props: SECTION_PROPS_SCHEMAS.productScreens,
  }),
  z.object({ id: SectionIdSchema, type: z.literal("pricing"), props: SECTION_PROPS_SCHEMAS.pricing }),
]);

export const LandingSectionsSchema = z.array(SectionInstanceSchema);

export const LandingDocSchema: z.ZodType<LandingDoc> = z.object({
  version: z.literal(1),
  sections: z.array(SectionInstanceSchema),
  nav: z.array(NavItemSchema),
  footer: z.object({
    columns: z.array(
      z.object({ title: z.string().min(1).max(40), links: z.array(NavItemSchema) }),
    ),
    legalLinks: z.array(NavItemSchema),
  }),
});

export type SectionProps<T extends SectionType> = z.infer<
  (typeof SECTION_PROPS_SCHEMAS)[T]
>;
