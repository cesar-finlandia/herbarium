// The leaf the Studio route templates render docs through (the about, privacy and terms pages that `studio:seed apply` writes
// import `@/components/studio-page`). Server component: the same render path as the home page (renderLanding over the
// generated doc with the brand name, the brand assets and LANDING_CSS inlined).
import { LANDING_CSS, renderLanding } from "@fp/sections";
import type { LandingDoc, RenderCtx } from "@fp/sections";
import type { JSX } from "react";
import { BRAND } from "@/studio/brand.generated";
import { brandAssets } from "../brand-assets.js";

export function StudioPage({ doc }: { doc: LandingDoc }): JSX.Element {
  const ctx: RenderCtx = { brandName: BRAND.name, assets: brandAssets(), articles: [] };
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: LANDING_CSS }} />
      {renderLanding(doc, ctx)}
    </>
  );
}
