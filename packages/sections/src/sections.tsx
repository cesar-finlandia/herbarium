// Static section renderers (DPS-SECTIONS WU-3). Plain semantic HTML, classes
// from LANDING_CSS only; no client JS, no animations, no icon fonts.
// Value props and steps use numerals/typography, never icon-in-circle grids.
import type { ReactElement } from "react";
import type { RenderCtx } from "./types.js";
import { VIDEO_PENDING_DEFAULT, type SectionProps } from "./schemas.js";

export interface SectionViewProps<P> {
  props: P;
  ctx: RenderCtx;
}

function CtaLink({
  label,
  href,
  secondary,
}: {
  label: string;
  href: string;
  secondary?: boolean;
}): ReactElement {
  return (
    <a href={href} className={secondary === true ? "ls-btn-secondary" : "ls-btn"}>
      {label}
    </a>
  );
}

export function HeroSection({
  props,
  ctx,
}: SectionViewProps<SectionProps<"hero">>): ReactElement {
  const asset =
    props.imageSlot !== undefined ? ctx.assets[props.imageSlot] : undefined;
  const alt = props.imageAlt ?? `${ctx.brandName} ${props.headline}`;
  const body = (
    <div>
      <h1>{props.headline}</h1>
      <p className="ls-lede">{props.sub}</p>
      <div className="ls-cta-row">
        <CtaLink label={props.primaryCta.label} href={props.primaryCta.href} />
        {props.secondaryCta !== undefined && (
          <CtaLink
            label={props.secondaryCta.label}
            href={props.secondaryCta.href}
            secondary
          />
        )}
      </div>
      {props.proof !== undefined && <p className="ls-proof">{props.proof}</p>}
    </div>
  );
  const image = asset !== undefined && (
    <img
      className="ls-hero-img"
      src={asset.src}
      width={asset.width}
      height={asset.height}
      alt={alt}
      fetchPriority="high"
    />
  );
  if (props.variant === "centered") {
    return (
      <section className="ls-section ls-hero-centered">
        {body}
        {image}
      </section>
    );
  }
  if (props.variant === "stacked") {
    return (
      <section className="ls-section ls-hero-stacked">
        {image}
        {body}
      </section>
    );
  }
  return (
    <section className="ls-section">
      <div className="ls-hero-grid ls-hero-split">
        {body}
        {image}
      </div>
    </section>
  );
}

export function ValuePropsSection({
  props,
}: SectionViewProps<SectionProps<"valueProps">>): ReactElement {
  return (
    <section className="ls-section">
      <h2>{props.title}</h2>
      <ol className="ls-cards">
        {props.items.map((item, i) => (
          <li key={`${i}-${item.title}`} className="ls-card">
            <span className="ls-num" aria-hidden="true">
              {String(i + 1).padStart(2, "0")}
            </span>
            <h3>{item.title}</h3>
            <p>{item.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function HowItWorksSection({
  props,
}: SectionViewProps<SectionProps<"howItWorks">>): ReactElement {
  return (
    <section className="ls-section">
      <h2>{props.title}</h2>
      <ol className="ls-steps">
        {props.steps.map((step) => (
          <li key={step.title}>
            <h3>{step.title}</h3>
            <p>{step.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function FeatureGridSection({
  props,
}: SectionViewProps<SectionProps<"featureGrid">>): ReactElement {
  return (
    <section className="ls-section">
      <h2>{props.title}</h2>
      <ul className="ls-cards">
        {props.items.map((item) => (
          <li key={item.title} className="ls-card">
            <h3>
              {item.href !== undefined ? (
                <a href={item.href}>{item.title}</a>
              ) : (
                item.title
              )}
            </h3>
            <p>{item.body}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ShowcaseSection({
  props,
  ctx,
}: SectionViewProps<SectionProps<"showcase">>): ReactElement {
  return (
    <section className="ls-section">
      <h2>{props.title}</h2>
      <div className="ls-entries">
        {props.entries.map((entry) => {
          const asset =
            entry.imageSlot !== undefined
              ? ctx.assets[entry.imageSlot]
              : undefined;
          return (
            <article key={entry.label} className="ls-entry">
              {asset !== undefined && (
                <img
                  src={asset.src}
                  width={asset.width}
                  height={asset.height}
                  alt={asset.alt}
                  loading="lazy"
                />
              )}
              <div>
                <h3>{entry.label}</h3>
                <p>{entry.blurb}</p>
                <p>
                  <a href={entry.href}>Open {entry.label}</a>
                </p>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

export function ArticlesTeaserSection({
  props,
  ctx,
}: SectionViewProps<SectionProps<"articlesTeaser">>): ReactElement {
  const articles = (ctx.articles ?? []).slice(0, props.count);
  return (
    <section className="ls-section">
      <h2>{props.title}</h2>
      <ul className="ls-cards">
        {articles.map((article) => (
          <li key={article.href} className="ls-card">
            <h3>
              <a href={article.href}>{article.title}</a>
            </h3>
            <p>{article.blurb}</p>
          </li>
        ))}
      </ul>
      <p>
        <a href={props.href}>Browse all articles</a>
      </p>
    </section>
  );
}

export function FaqSection({
  props,
}: SectionViewProps<SectionProps<"faq">>): ReactElement {
  return (
    <section className="ls-section ls-faq">
      <h2>{props.title}</h2>
      {props.items.map((item) => (
        <details key={item.q}>
          <summary>{item.q}</summary>
          <p>{item.a}</p>
        </details>
      ))}
    </section>
  );
}

export function CtaSection({
  props,
}: SectionViewProps<SectionProps<"cta">>): ReactElement {
  return (
    <section className="ls-section">
      <div className="ls-cta">
        <h2>{props.headline}</h2>
        {props.body !== undefined && <p className="ls-lede">{props.body}</p>}
        <div className="ls-cta-row">
          <CtaLink label={props.button.label} href={props.button.href} />
        </div>
      </div>
    </section>
  );
}

export function StatStripSection({
  props,
}: SectionViewProps<SectionProps<"statStrip">>): ReactElement {
  return (
    <section className="ls-section">
      <ul className="ls-stats">
        {props.items.map((item) => (
          <li key={`${item.value}-${item.label}`}>
            <span className="ls-value">{item.value}</span>
            <span>{item.label}</span>
            <span className="ls-source">Source: {item.sourceNote}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function TextBlockSection({
  props,
}: SectionViewProps<SectionProps<"textBlock">>): ReactElement {
  return (
    <section className="ls-section">
      {props.title !== undefined && <h2>{props.title}</h2>}
      {props.paragraphs.map((paragraph, i) => (
        <p key={i}>{paragraph}</p>
      ))}
    </section>
  );
}

/**
 * videoEmbed click-to-play script (DPS-COMMERCIAL WU-2). Inlined once per
 * page by renderLanding when a videoEmbed with an id is present. The player
 * URL template travels in the script tag's own data attribute, so no
 * third-party request happens before the click.
 */
export const VIDEO_CLICK_SCRIPT = [
  "(function(){",
  'var s=document.currentScript;',
  'var base=(s&&s.getAttribute("data-embed-base"))||"";',
  'document.addEventListener("click",function(e){',
  'var b=e.target&&e.target.closest?e.target.closest("button[data-video-id]"):null;',
  "if(!b)return;",
  'var box=b.closest("[data-video]");if(!box)return;',
  'var f=document.createElement("iframe");',
  'f.src=base+b.getAttribute("data-video-id")+"?autoplay=1";',
  'f.setAttribute("allow","autoplay; encrypted-media");f.setAttribute("allowfullscreen","");',
  "box.replaceChildren(f);",
  "});",
  "})();",
].join("\n");

export function VideoEmbedSection({
  props,
  ctx,
}: SectionViewProps<SectionProps<"videoEmbed">>): ReactElement {
  const poster = ctx.assets[props.posterSlot];
  return (
    <section className="ls-section ls-video">
      <h2>{props.title}</h2>
      <div data-video={props.youtubeId ?? "pending"}>
        {poster !== undefined && (
          <img
            src={poster.src}
            width={poster.width}
            height={poster.height}
            alt={props.title}
            loading="lazy"
          />
        )}
        {props.youtubeId !== undefined ? (
          <button type="button" className="ls-btn" data-video-id={props.youtubeId} aria-label={`Play: ${props.title}`}>
            Play
          </button>
        ) : (
          <p>{props.pendingLabel ?? VIDEO_PENDING_DEFAULT}</p>
        )}
      </div>
      {props.caption !== undefined && <p className="ls-lede">{props.caption}</p>}
    </section>
  );
}

export function SplitFeatureSection({
  props,
  ctx,
}: SectionViewProps<SectionProps<"splitFeature">>): ReactElement {
  const asset = ctx.assets[props.imageSlot];
  const image = asset !== undefined && (
    <img
      className="ls-split-img"
      src={asset.src}
      width={asset.width}
      height={asset.height}
      alt={props.imageAlt}
      loading="lazy"
    />
  );
  const text = (
    <div>
      <h2>{props.title}</h2>
      <p className="ls-lede">{props.body}</p>
      {props.bullets !== undefined && (
        <ul>
          {props.bullets.map((bullet) => (
            <li key={bullet}>{bullet}</li>
          ))}
        </ul>
      )}
      {props.cta !== undefined && (
        <p>
          <CtaLink label={props.cta.label} href={props.cta.href} />
        </p>
      )}
    </div>
  );
  return (
    <section className="ls-section">
      <div className={props.imageSide === "left" ? "ls-split ls-split-left" : "ls-split"}>
        {props.imageSide === "left" ? (
          <>
            {image}
            {text}
          </>
        ) : (
          <>
            {text}
            {image}
          </>
        )}
      </div>
    </section>
  );
}

function screenAnchor(label: string): string {
  const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return `screen-${slug}`;
}

export function ProductScreensSection({
  props,
  ctx,
}: SectionViewProps<SectionProps<"productScreens">>): ReactElement {
  const [first, ...rest] = props.screens;
  const shot = (screen: (typeof props.screens)[number], large: boolean) => {
    const asset = screen.imageSlot !== undefined ? ctx.assets[screen.imageSlot] : undefined;
    const anchor = screenAnchor(screen.label);
    return (
      <figure key={screen.label} className={large ? "ls-screen-large" : "ls-screen"}>
        {asset !== undefined && (
          <img
            src={asset.src}
            width={asset.width}
            height={asset.height}
            alt={screen.caption}
            loading="lazy"
          />
        )}
        <figcaption id={anchor}>{screen.caption}</figcaption>
      </figure>
    );
  };
  return (
    <section className="ls-section ls-screens">
      <h2>{props.title}</h2>
      {props.sub !== undefined && <p className="ls-lede">{props.sub}</p>}
      <ul className="ls-screen-labels">
        {props.screens.map((screen) => (
          <li key={screen.label}>
            <a href={`#${screenAnchor(screen.label)}`}>{screen.label}</a>
          </li>
        ))}
      </ul>
      {first !== undefined && shot(first, true)}
      {rest.length > 0 && <div className="ls-screen-row">{rest.map((screen) => shot(screen, false))}</div>}
    </section>
  );
}

export function PricingSection({
  props,
}: SectionViewProps<SectionProps<"pricing">>): ReactElement {
  return (
    <section className="ls-section ls-pricing">
      <h2>{props.title}</h2>
      {props.sub !== undefined && <p className="ls-lede">{props.sub}</p>}
      <ul className="ls-plans">
        {props.plans.map((plan) => (
          <li
            key={plan.name}
            className="ls-plan"
            data-highlighted={plan.highlighted === true ? "true" : "false"}
          >
            <h3>{plan.name}</h3>
            <p className="ls-price">
              {plan.price}
              {plan.period !== undefined && <span> {plan.period}</span>}
            </p>
            <p>{plan.summary}</p>
            <ul>
              {plan.features.map((feature) => (
                <li key={feature}>{feature}</li>
              ))}
            </ul>
            <p>
              <CtaLink label={plan.cta.label} href={plan.cta.href} />
            </p>
          </li>
        ))}
      </ul>
      {props.note !== undefined && <p className="ls-lede">{props.note}</p>}
    </section>
  );
}
