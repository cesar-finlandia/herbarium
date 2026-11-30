import { LoginScreen } from "@fp/product-shell";
import { BRAND } from "@/studio/brand.generated";

// Same-origin paths only: the login API sanitises the return path again and falls back to the surface root.
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ returnTo?: string | string[] }>;
}): Promise<React.JSX.Element> {
  const params = await searchParams;
  const raw = Array.isArray(params.returnTo) ? params.returnTo[0] : params.returnTo;
  const returnTo = typeof raw === "string" && raw.startsWith("/") && !raw.startsWith("//") ? raw : "/dashboard";
  // A sign-in page is bare (audit §9, DP-LANDING ruling C-006 for "/"): it has no
  // app shell, so it owes neither an explainer nor tour anchors. The kit screen
  // itself is owned by @fp/product-shell and stays untouched. The marker sits on
  // the page container (not a sibling span): the render audit exempts bare-page
  // descendants, and only an ancestor covers the kit screen's texts. The kit
  // checkbox reads --color-accent, which no shell sets on this route, so the
  // page maps it to the brand accent (Header.tsx does the same for --k-accent
  // on "/"); without it the box falls back to the browser's own blue.
  // Ruling on C-012 §4 (F-43-63): the kit form reads the --color-* host tokens
  // (ui/primitives: Input background --color-bg, foreground --color-fg, border
  // --color-border; Button secondary/ghost the same). The page set only the
  // accent, so in the dark theme every surface fell back to white. The dark
  // mapping below points the surface tokens at the brand theme tokens, which
  // already follow the theme — including the page surface itself (no public
  // stylesheet paints the bare-page container, so it stayed white while the
  // mapped ink went light) — and the accent pair at the product's own passing
  // dark button pair (white on dark --accent fails AA; --primary-on on
  // --primary is the landing's AA pair). The light theme keeps the kit
  // fallbacks and the accent mapping, unchanged.
  return (
    <div data-bare-page="">
      <style>{":root{--color-accent:var(--accent)}html[data-theme=\"dark\"]{--color-bg:var(--paper);--color-fg:var(--ink);--color-border:var(--line);--color-accent:var(--primary);--color-accent-contrast:var(--primary-on)}html[data-theme=\"dark\"] [data-bare-page]{background:var(--paper);color:var(--ink)}"}</style>
      <LoginScreen lang="en" brandName={BRAND.name} {...(returnTo === undefined ? {} : { returnTo })} />
    </div>
  );
}
