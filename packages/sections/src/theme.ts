// Theme: brand tokens → CSS + the single landing stylesheet (DPS-SECTIONS
// WU-2/WU-3). Components use the variables below; no hard-coded brand colour
// may appear in `LANDING_CSS`.
import type { DerivedPalette, FontId } from "./types.js";

const DISPLAY_STACK: Record<FontId, string> = {
  archivo: "Archivo",
  bricolage: "Bricolage",
  fraunces: "Fraunces",
  inter: "Inter",
  raleway: "Raleway",
};

const BODY_STACK: Record<FontId, string> = {
  archivo: "Archivo",
  bricolage: "Bricolage",
  fraunces: "Fraunces",
  inter: "Inter",
  raleway: "Raleway",
};

/**
 * brandCss: `:root` custom properties for every palette token, font stacks,
 * and `@font-face` rules for the two fonts (apps serve the woff2 files
 * under `/fonts/`; file list in the landing plan).
 */
function paletteDecls(
  palette: DerivedPalette,
  fonts: { display: FontId; body: FontId },
): string {
  const vars: [string, string][] = [
    ["--ink", palette.ink],
    ["--paper", palette.paper],
    ["--surface", palette.surface],
    ["--line", palette.line],
    ["--muted", palette.muted],
    ["--primary", palette.primary],
    ["--accent", palette.accent],
    ["--primary-text", palette.primaryText],
    ["--accent-text", palette.accentText],
    ["--primary-on", palette.primaryOn],
    ["--accent-on", palette.accentOn],
    ["--font-display", `${DISPLAY_STACK[fonts.display]},Georgia,serif`],
    ["--font-body", `${BODY_STACK[fonts.body]},system-ui,sans-serif`],
  ];
  return vars.map(([k, v]) => `${k}:${v};`).join("");
}

export function brandCss(
  palette: DerivedPalette,
  fonts: { display: FontId; body: FontId },
  dark?: DerivedPalette,
): string {
  const root = `:root{${paletteDecls(palette, fonts)}}`;
  const faces = [...new Set([fonts.display, fonts.body])]
    .map(
      (id) =>
        `@font-face{font-family:"${DISPLAY_STACK[id]}";src:url("/fonts/${id}-var-latin.woff2") format("woff2");font-display:swap;}`,
    )
    .join("");
  if (dark === undefined) return `${root}${faces}`;
  const darkDecls = paletteDecls(dark, fonts);
  const darkRule = `:root[data-theme="dark"]{${darkDecls}}`;
  const autoRule = `@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){${darkDecls}}}`;
  return `${root}${faces}${darkRule}${autoRule}`;
}

/**
 * LANDING_CSS: the only stylesheet section components may use. Plain
 * typography + CSS grid with clamp(); no gradients, no animations (so
 * `prefers-reduced-motion` holds trivially), visible focus outlines.
 */
export const LANDING_CSS = [
  ".ls-page{background:var(--paper);color:var(--ink);font-family:var(--font-body);line-height:1.6;margin:0}",
  ".ls-shell{max-width:72rem;margin:0 auto;padding:0 clamp(1rem,4vw,2.5rem)}",
  ".ls-nav{display:flex;flex-wrap:wrap;gap:0.5rem 1.5rem;align-items:center;padding:1rem 0;border-bottom:1px solid var(--line)}",
  ".ls-nav .ls-brand{font-family:var(--font-display);font-weight:700;margin-right:auto;text-decoration:none;color:var(--ink)}",
  ".ls-nav a{color:var(--ink);text-underline-offset:3px}",
  ".ls-header--controls{display:flex;align-items:flex-start;gap:0.75rem}",
  ".ls-header--controls .ls-nav{flex:1 1 auto;min-width:0}",
  ".ls-nav-controls{position:fixed;top:12px;inset-inline-end:12px;z-index:50;display:inline-flex;align-items:center}",
  ".ls-nav a.ls-nav-cta{display:inline-block;background:var(--k-accent,#2F5D8A);border:2px solid var(--k-accent,#2F5D8A);color:var(--k-accent-contrast,#FFFFFF);padding:0.4rem 1.1rem;border-radius:0.5rem;text-decoration:none;font-weight:600}",
  ".ls-section{padding:clamp(2rem,6vw,4.5rem) 0;border-bottom:1px solid var(--line)}",
  ".ls-section h1,.ls-section h2{font-family:var(--font-display);line-height:1.15;margin:0 0 1rem;max-width:40rem}",
  ".ls-section h1{font-size:clamp(2rem,5vw,3.25rem)}",
  ".ls-section h2{font-size:clamp(1.5rem,3.5vw,2.25rem)}",
  ".ls-lede{font-size:clamp(1.05rem,2vw,1.3rem);color:var(--muted);max-width:38rem}",
  ".ls-hero-grid{display:grid;gap:2rem;grid-template-columns:1fr}",
  "@media(min-width:60rem){.ls-hero-grid{grid-template-columns:1.1fr 1fr;align-items:center}}",
  ".ls-cta-row{display:flex;flex-wrap:wrap;gap:0.75rem;margin-top:1.5rem}",
  ".ls-btn{display:inline-block;background:var(--primary);color:var(--primary-on);padding:0.7rem 1.4rem;border-radius:0.5rem;text-decoration:none;font-weight:600}",
  ".ls-btn-secondary{display:inline-block;border:2px solid var(--primary);color:var(--primary-text);padding:0.6rem 1.3rem;border-radius:0.5rem;text-decoration:none;font-weight:600}",
  ".ls-hero-img{width:100%;height:auto;border-radius:0.75rem;border:1px solid var(--line)}",
  ".ls-cards{list-style:none;margin:2rem 0 0;padding:0;display:grid;gap:1.25rem;grid-template-columns:1fr}",
  "@media(min-width:45rem){.ls-cards{grid-template-columns:repeat(2,1fr)}}",
  ".ls-card{background:var(--surface);border:1px solid var(--line);border-radius:0.75rem;padding:1.25rem 1.5rem}",
  ".ls-card h3{font-family:var(--font-display);margin:0 0 0.5rem;font-size:1.15rem}",
  ".ls-card p{margin:0;color:var(--muted)}",
  ".ls-num{font-family:var(--font-display);font-size:1.6rem;color:var(--primary-text);display:block}",
  ".ls-steps{list-style:none;margin:2rem 0 0;padding:0;display:grid;gap:1rem;counter-reset:step}",
  ".ls-steps li{counter-increment:step;background:var(--surface);border:1px solid var(--line);border-radius:0.75rem;padding:1.25rem 1.5rem 1.25rem 4.5rem;position:relative}",
  ".ls-steps li::before{content:counter(step);position:absolute;left:1.25rem;top:1rem;font-family:var(--font-display);font-size:1.75rem;color:var(--accent-text)}",
  ".ls-steps h3{margin:0 0 0.5rem;font-size:1.15rem}",
  ".ls-steps p{margin:0;color:var(--muted)}",
  ".ls-entries{display:grid;gap:1.25rem;grid-template-columns:1fr;margin-top:2rem}",
  "@media(min-width:45rem){.ls-entries{grid-template-columns:repeat(2,1fr)}}",
  ".ls-entry{background:var(--surface);border:1px solid var(--line);border-radius:0.75rem;overflow:hidden}",
  ".ls-entry img{width:100%;height:auto;display:block}",
  ".ls-entry div{padding:1.25rem 1.5rem}",
  ".ls-faq details{background:var(--surface);border:1px solid var(--line);border-radius:0.5rem;padding:0.9rem 1.2rem;margin-top:0.75rem}",
  ".ls-faq summary{cursor:pointer;font-weight:600}",
  ".ls-stats{list-style:none;margin:2rem 0 0;padding:1.5rem;display:grid;gap:1.5rem;grid-template-columns:repeat(2,1fr);background:var(--surface);border:1px solid var(--line);border-radius:0.75rem}",
  "@media(min-width:45rem){.ls-stats{grid-template-columns:repeat(4,1fr)}}",
  ".ls-stats .ls-value{font-family:var(--font-display);font-size:2rem;display:block}",
  ".ls-stats .ls-source{display:block;font-size:0.8rem;color:var(--muted);margin-top:0.25rem}",
  ".ls-cta{text-align:left;background:var(--surface);border:1px solid var(--line);border-radius:1rem;padding:clamp(1.5rem,4vw,3rem)}",
  ".ls-proof{color:var(--muted);font-size:0.95rem;margin:1rem 0 0}",
  ".ls-hero-centered{text-align:center;max-width:56rem;margin:0 auto}",
  ".ls-hero-centered .ls-cta-row{justify-content:center}",
  ".ls-hero-centered .ls-hero-img{margin-top:2rem}",
  ".ls-hero-stacked{max-width:56rem;margin:0 auto}",
  ".ls-hero-stacked .ls-hero-img{margin-bottom:2rem}",
  ".ls-split{display:grid;gap:2rem;grid-template-columns:1fr}",
  ".ls-split-img{order:-1;width:100%;height:auto;border-radius:0.75rem;border:1px solid var(--line)}",
  "@media(min-width:56.25rem){.ls-split{grid-template-columns:1fr 1fr;align-items:center}.ls-split-img{order:0}}",
  ".ls-video img{width:100%;height:auto;border-radius:0.75rem;border:1px solid var(--line)}",
  ".ls-video button{margin-top:1rem;font:inherit;cursor:pointer}",
  ".ls-screen-labels{list-style:none;margin:1.5rem 0 0;padding:0;display:flex;flex-wrap:wrap;gap:0.5rem 1.5rem}",
  ".ls-screen-large{margin:2rem 0 0}",
  ".ls-screen-large img{width:100%;height:auto;display:block;border:1px solid var(--line);border-radius:0.75rem}",
  ".ls-screen-row{display:grid;gap:1.25rem;grid-template-columns:1fr;margin-top:1.25rem}",
  "@media(min-width:45rem){.ls-screen-row{grid-template-columns:repeat(3,1fr)}}",
  ".ls-screen{margin:0}",
  ".ls-screen img{width:100%;height:auto;display:block;border:1px solid var(--line);border-radius:0.75rem}",
  ".ls-screens figcaption{color:var(--muted);font-size:0.95rem;margin-top:0.5rem}",
  ".ls-plans{list-style:none;margin:2rem 0 0;padding:0;display:grid;gap:1.25rem;grid-template-columns:1fr}",
  "@media(min-width:45rem){.ls-plans{grid-template-columns:repeat(3,1fr)}}",
  ".ls-plan{background:var(--surface);border:1px solid var(--line);border-radius:0.75rem;padding:1.25rem 1.5rem}",
  '.ls-plan[data-highlighted="true"]{border:2px solid var(--primary)}',
  ".ls-plan h3{font-family:var(--font-display);margin:0 0 0.5rem;font-size:1.25rem}",
  ".ls-price{font-family:var(--font-display);font-size:1.75rem;margin:0 0 0.5rem}",
  ".ls-plan ul{margin:1rem 0;padding-left:1.25rem;color:var(--muted)}",
  ".ls-footer{padding:2.5rem 0 3rem;color:var(--muted);font-size:0.95rem}",
  ".ls-footer nav{display:flex;flex-wrap:wrap;gap:0.5rem 1.5rem;margin-top:1rem}",
  ".ls-footer a{color:var(--muted)}",
  "a:focus-visible,button:focus-visible,summary:focus-visible{outline:3px solid var(--accent);outline-offset:2px}",
  "@media(prefers-reduced-motion:reduce){.ls-page *{transition:none;animation:none}}",
].join("\n");
