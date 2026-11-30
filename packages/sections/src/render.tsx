// Page shell + landing renderer (DPS-SECTIONS WU-4). Pure React, no client
// JS: nav and footer are part of the shell so About/Legal pages can reuse
// `SiteShell` with their own children. Unknown section types render an HTML
// comment (plus a dev-only console warning) and never throw.
import type { ReactElement, ReactNode } from "react";
import { SECTION_REGISTRY } from "./registry.js";
import { VIDEO_CLICK_SCRIPT } from "./sections.js";
import type { FooterDoc, LandingDoc, NavItem, RenderCtx } from "./types.js";

function escComment(s: string): string {
  return s.replace(/-/g, "&#45;");
}

function UnknownSection({ type }: { type: string }): ReactElement {
  if (process.env["NODE_ENV"] !== "production") {
    console.warn(`[sections] unknown section type: ${type}`);
  }
  return (
    <div
      dangerouslySetInnerHTML={{
        __html: `<!-- unknown section ${escComment(type)} -->`,
      }}
    />
  );
}

export function SiteShell({
  brandName,
  nav,
  footer,
  children,
  headerControls,
}: {
  brandName: string;
  nav: NavItem[];
  footer: FooterDoc;
  children: ReactNode;
  /**
   * Optional trailing header controls (e.g. a theme toggle). Rendered in
   * a fixed trailing slot beside the nav — outside the nav's wrapping flow
   * so the control stays top-right at 390 px. Absent renders exactly the
   * old header.
   */
  headerControls?: ReactNode;
}): ReactElement {
  const items = nav.map((item) =>
    item.kind === "button" ? (
      <a key={`${item.kind}:${item.href}:${item.label}`} href={item.href} role="button" className="ls-nav-cta">
        {item.label}
      </a>
    ) : (
      <a key={`${item.href}:${item.label}`} href={item.href}>
        {item.label}
      </a>
    ),
  );
  return (
    <div className="ls-page">
      <div className="ls-shell">
        {headerControls === undefined ? (
          <header>
            <nav className="ls-nav" aria-label="Primary">
              <a className="ls-brand" href="/">
                {brandName}
              </a>
              {items}
            </nav>
          </header>
        ) : (
          <header className="ls-header--controls">
            <nav className="ls-nav" aria-label="Primary">
              <a className="ls-brand" href="/">
                {brandName}
              </a>
              {items}
            </nav>
            <span className="ls-nav-controls">{headerControls}</span>
          </header>
        )}
        <main>{children}</main>
        <footer className="ls-footer">
          {footer.columns.map((column) => (
            <section key={column.title} aria-label={column.title}>
              <h2>{column.title}</h2>
              <nav aria-label={column.title}>
                {column.links.map((item) => (
                  <a key={item.href} href={item.href}>
                    {item.label}
                  </a>
                ))}
              </nav>
            </section>
          ))}
          <nav aria-label="Legal">
            {footer.legalLinks.map((item) => (
              <a key={item.href} href={item.href}>
                {item.label}
              </a>
            ))}
          </nav>
        </footer>
      </div>
    </div>
  );
}

/**
 * renderLanding: doc.sections → components in order, inside the SiteShell.
 * `opts.headerControls` forwards to the shell; unset renders exactly the
 * old header.
 */
export function renderLanding(doc: LandingDoc, ctx: RenderCtx, opts?: { headerControls?: ReactNode }): ReactElement {
  const needsVideo = doc.sections.some(
    (section) =>
      section.type === "videoEmbed" &&
      typeof section.props === "object" &&
      section.props !== null &&
      "youtubeId" in section.props &&
      typeof (section.props as { youtubeId?: unknown }).youtubeId === "string",
  );
  return (
    <SiteShell brandName={ctx.brandName} nav={doc.nav} footer={doc.footer} headerControls={opts?.headerControls}>
      {doc.sections.map((section) => {
        const found = (
          SECTION_REGISTRY as Partial<
            Record<string, (typeof SECTION_REGISTRY)[keyof typeof SECTION_REGISTRY]>
          >
        )[section.type];
        if (found === undefined) {
          return <UnknownSection key={section.id} type={section.type} />;
        }
        const { Component } = found;
        return <Component key={section.id} props={section.props} ctx={ctx} />;
      })}
      {needsVideo && (
        <script
          data-embed-base="https://www.youtube-nocookie.com/embed/"
          dangerouslySetInnerHTML={{ __html: VIDEO_CLICK_SCRIPT }}
        />
      )}
    </SiteShell>
  );
}
