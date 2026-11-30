// @studio-managed v1 sha256:939c4cea5904acb9636d220f136c1813f4cb0a6f83e746bed7069e88bc68522d
import { renderLanding } from "@fp/sections";
import type { RenderCtx } from "@fp/sections";
import { BRAND } from "@/studio/brand.generated";
import { LANDING_DOC } from "@/studio/landing.generated";
import { brandAssets } from "../brand-assets.js";

export const dynamic = "force-static";

export default function HomePage(): React.JSX.Element {
  const ctx: RenderCtx = { brandName: BRAND.name, assets: brandAssets(), articles: [] };
  return renderLanding(LANDING_DOC, ctx);
}
