// The product starter: creates apps/<slug> from nothing in one call.
// Binds DP-WEB-SHELL section 3 (starter) and section 5.2 (the file table).
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { wrapManaged } from "./managed.js";

export interface StarterOptions {
  repoRoot: string;
  slug: string;
  title: string;
  language: "en" | "es";
  fontsDir?: string;
}

export interface StarterResult {
  created: string[];
  kept: string[];
}

const FONT_FAMILIES = ["archivo", "bricolage", "fraunces", "inter", "raleway"];

function slugConst(slug: string): string {
  return `${slug.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}_ROUTES`;
}

function repoPath(repoRoot: string, abs: string): string {
  return path.relative(repoRoot, abs).split(path.sep).join("/");
}

/** True when the text carries a managed header whose hash matches its body. */
function hasValidManagedHeader(text: string): boolean {
  const firstLine = (text.split("\n", 1)[0] ?? "").replace(/\r$/, "");
  const match = /^\/\/ @studio-managed v1 sha256:([0-9a-f]{64})$/.exec(firstLine);
  if (match === null) return false;
  const firstNl = text.indexOf("\n");
  const body = (firstNl === -1 ? "" : text.slice(firstNl + 1)).replaceAll("\r\n", "\n");
  return createHash("sha256").update(body, "utf8").digest("hex") === match[1];
}

function placeFile(
  abs: string,
  content: string,
  managed: boolean,
  repoRoot: string,
  created: string[],
  kept: string[],
): void {
  const rel = repoPath(repoRoot, abs);
  if (existsSync(abs)) {
    const current = readFileSync(abs, "utf8");
    if (current === content) return;
    if (managed && hasValidManagedHeader(current)) {
      writeFileSync(abs, content);
      created.push(rel);
      return;
    }
    kept.push(rel);
    return;
  }
  mkdirSync(path.dirname(abs), { recursive: true });
  writeFileSync(abs, content);
  created.push(rel);
}

function packageJson(slug: string): string {
  return (
    JSON.stringify(
      {
        name: slug,
        private: true,
        type: "module",
        version: "0.1.0",
        dependencies: {
          "@fp/kernel": "workspace:*",
          "@fp/sections": "workspace:*",
          "@fp/ui": "workspace:*",
          "@fp/product-shell": "workspace:*",
          next: "15.5.25",
          react: "19.2.0",
          "react-dom": "19.2.0",
        },
        devDependencies: {
          typescript: "5.6.3",
        },
        scripts: {
          dev: "next dev",
          build: "next build",
          start: "next start",
          typecheck: "tsc --noEmit",
        },
      },
      null,
      2,
    ) + "\n"
  );
}

const TSCONFIG = `{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "baseUrl": ".",
    "paths": {
      "@/*": ["./src/*"]
    },
    "outDir": "dist",
    "rootDir": ".",
    "lib": ["ES2023", "DOM", "DOM.Iterable"],
    "jsx": "preserve",
    "types": ["node", "react", "react-dom"],
    "allowJs": true,
    "noEmit": true,
    "incremental": true,
    "plugins": [{ "name": "next" }]
  },
  "include": ["src/**/*", ".next/types/**/*.ts"]
}
`;

const NEXT_CONFIG = `// Next config for a starter app (product-shell). The account and login routes (/v1/auth/*, /v1/login/*) are served by apps/api;
// the app proxies them so the session cookie is first-party. FP_API_ORIGIN names the API (default: the local stack).
const apiOrigin = process.env.FP_API_ORIGIN ?? "http://127.0.0.1:4101";
const nextConfig = {
  async rewrites() {
    return [
      { source: "/v1/:path*", destination: \`\${apiOrigin}/v1/:path*\` },
      { source: "/signin/google/callback", destination: \`\${apiOrigin}/v1/login/google/callback\` },
      { source: "/signin/microsoft/callback", destination: \`\${apiOrigin}/v1/login/microsoft/callback\` },
    ];
  },
};
export default nextConfig;
`;

const NEXT_ENV_DTS = `/// <reference types="next" />
/// <reference types="next/image-types/global" />
/// <reference path="./.next/types/routes.d.ts" />

// NOTE: This file should not be edited
// see https://nextjs.org/docs/app/api-reference/config/typescript for more information.
`;

function routesTs(slug: string, key: string): string {
  return `// Routes for ${slug} (${key}).
export const ${key} = {
  home: "/",
  about: "/about",
  privacy: "/privacy",
  terms: "/terms",
  login: "/login",
  signup: "/signup",
  forgot: "/forgot",
  reset: "/reset",
  activate: "/activate",
  link: "/signin/link",
  dashboard: "/dashboard",
  guide: "/dashboard/guide",
} as const;
`;
}

const BRAND_ASSETS = `// Brand asset map: reads public/brand the way another app of the platform does and
// exposes each parsable file as an AssetRef for the landing RenderCtx.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { AssetRef } from "@fp/sections";

function svgDims(text: string): { width: number; height: number } | null {
  const viewBox = /viewBox="[\\d.\\-+]+\\s+[\\d.\\-+]+\\s+([\\d.]+)\\s+([\\d.]+)"/.exec(text);
  if (viewBox !== null) {
    return { width: Math.round(Number(viewBox[1])), height: Math.round(Number(viewBox[2])) };
  }
  return null;
}

/** All parsable files under public/brand, keyed by basename. */
export function brandAssets(): Record<string, AssetRef> {
  const dir = path.join(process.cwd(), "public", "brand");
  let files: string[];
  try {
    files = readdirSync(dir);
  } catch {
    return {};
  }
  const out: Record<string, AssetRef> = {};
  for (const file of files) {
    const ext = path.extname(file).toLowerCase();
    if (ext !== ".png" && ext !== ".svg") continue;
    const key = path.basename(file, path.extname(file));
    try {
      const dims = svgDims(readFileSync(path.join(dir, file), "utf8"));
      if (dims === null) continue;
      out[key] = { src: \`/brand/\${file}\`, width: dims.width, height: dims.height, alt: key };
    } catch {
      continue;
    }
  }
  return out;
}
`;

function headerTsx(themeKey: string): string {
  return `"use client";
import * as React from "react";
import { ShellHeader, httpAuth } from "@fp/product-shell";
import { NAV } from "@/studio/nav.generated";

// Client wrapper: the shell header with the server's answer to "who is signed in" and this product's theme key.
export function Header(props: { brandName: string }): React.JSX.Element {
  const auth = React.useMemo(() => httpAuth(), []);
  const [signedIn, setSignedIn] = React.useState(false);
  React.useEffect(() => {
    void auth.getSession().then((session) => setSignedIn(session !== null), () => setSignedIn(false));
  }, [auth]);
  return (
    <ShellHeader
      brandName={props.brandName}
      logoSrc="/brand/logo-mark.svg"
      nav={NAV}
      signedIn={signedIn}
      onSignOut={() => {
        void auth.signOut().then(() => {
          setSignedIn(false);
          window.location.assign("/");
        });
      }}
      themeStorageKey="${themeKey}"
    />
  );
}
`;
}

function layoutTsx(slug: string, themeKey: string, language: string): string {
  return `import type * as React from "react";
import { brandCss } from "@fp/sections";
import { themeInitScript } from "@fp/ui/craft";
import { BRAND } from "@/studio/brand.generated";
import { NAV } from "@/studio/nav.generated";
import { Header } from "./Header.js";

// Root layout for ${slug}: brand-driven chrome from the Studio-managed files.
export const metadata = {
  title: BRAND.name,
  description: BRAND.tagline,
  alternates: { canonical: "/" },
  icons: {
    icon: [{ url: "/brand/favicon-32.png", sizes: "32x32", type: "image/png" }],
    apple: [{ url: "/brand/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <html lang="${language}">
      <head>
        <style dangerouslySetInnerHTML={{ __html: brandCss(BRAND.palette, BRAND.fonts, BRAND.darkPalette) }} />
        <script dangerouslySetInnerHTML={{ __html: themeInitScript("${themeKey}") }} />
      </head>
      <body>
        <Header brandName={BRAND.name} />
        <main id="main">{children}</main>
        <footer>
          <nav aria-label="Footer">
            {NAV.map((item) => (
              <a key={item.href} href={item.href}>
                {item.label}
              </a>
            ))}
          </nav>
        </footer>
      </body>
    </html>
  );
}
`;
}

function homeTsx(): string {
  return `import { renderLanding } from "@fp/sections";
import type { RenderCtx } from "@fp/sections";
import { BRAND } from "@/studio/brand.generated";
import { LANDING_DOC } from "@/studio/landing.generated";
import { brandAssets } from "../brand-assets.js";

export const dynamic = "force-static";

export default function HomePage(): React.JSX.Element {
  const ctx: RenderCtx = { brandName: BRAND.name, assets: brandAssets(), articles: [] };
  return renderLanding(LANDING_DOC, ctx);
}
`;
}

function docTsx(kind: string, title: string): string {
  return `export default function ${kind}Page(): React.JSX.Element {
  return (
    <main>
      <h1>${kind} — ${title}</h1>
      <p>The ${kind.toLowerCase()} document for ${title}.</p>
    </main>
  );
}
`;
}

/** The sign-in and sign-up pages of a sold product: one screen of the login module each, the same backend. */
function authPageTsx(kind: "Login" | "Signup", language: string): string {
  const screen = kind === "Login" ? "LoginScreen" : "SignupScreen";
  return `import { ${screen} } from "@fp/product-shell";
import { BRAND } from "@/studio/brand.generated";

// Same-origin paths only: the login API sanitises the return path again and falls back to the surface root.
export default async function ${kind}Page({
  searchParams,
}: {
  searchParams: Promise<{ returnTo?: string | string[] }>;
}): Promise<React.JSX.Element> {
  const params = await searchParams;
  const raw = Array.isArray(params.returnTo) ? params.returnTo[0] : params.returnTo;
  const returnTo = typeof raw === "string" && raw.startsWith("/") && !raw.startsWith("//") ? raw : undefined;
  return <${screen} lang="${language}" brandName={BRAND.name} {...(returnTo === undefined ? {} : { returnTo })} />;
}
`;
}

function recoveryPageTsx(screen: "ForgotPasswordScreen" | "ResetPasswordScreen" | "ConfirmEmailScreen", language: string): string {
  return `import { ${screen} } from "@fp/product-shell";

export default function Page(): React.JSX.Element {
  return <${screen} lang="${language}" />;
}
`;
}

function linkPageTsx(language: string): string {
  return `"use client";
import { DEFAULT_AUTH_LINKS, LinkLandingHost } from "@fp/ui/login/host";

export default function SigninLinkPage(): React.JSX.Element {
  return <LinkLandingHost lang="${language}" base="/v1/login" links={DEFAULT_AUTH_LINKS} />;
}
`;
}

/** The product's own check of its authentication pages: every link the screens render has a page here (R8), and the screens speak the product language. */
function authPagesTest(slug: string, language: string): string {
  const es = language === "es";
  return `// @vitest-environment jsdom
// Authentication pages of ${slug}: scaffolded by the starter. Run from the repository root:
// npx vitest run apps/${slug}/test/auth-pages.test.tsx
import * as React from "react";
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { ForgotPasswordScreen, LoginScreen, SignupScreen } from "@fp/product-shell";

const APP = path.join("apps", "${slug}", "src", "app");

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function stubConfig(signUp: "open" | "invite_only"): void {
  vi.stubGlobal("fetch", async (input: string | URL | Request): Promise<Response> => {
    if (String(input).endsWith("/v1/login/config")) {
      return new Response(
        JSON.stringify({
          brandName: "Sample",
          supportUrl: "",
          termsUrl: "/terms",
          privacyUrl: "/privacy",
          signUp,
          methods: { email: true, passkey: false, google: false, password: true },
          passwordMinLength: 8,
          operator: false,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    return new Response("{}", { status: 404 });
  });
}

describe("${slug} authentication pages", () => {
  it("every page the sign-in, sign-up, forgot, reset and confirmation screens link to exists on this surface", () => {
    for (const route of ["login", "signup", "forgot", "reset", "activate", "signin/link", "terms", "privacy"]) {
      expect(fs.existsSync(path.join(APP, route, "page.tsx")), route).toBe(true);
    }
  });

  it("the sign-in page speaks the product language and links its siblings", async () => {
    stubConfig("open");
    const { container } = render(<LoginScreen lang="${language}" brandName="Sample" />);
    await waitFor(() => screen.getByRole("heading", { name: ${es ? '"Ingresar a Sample"' : '"Sign in to Sample"'} }));
    const hrefs = Array.from(container.querySelectorAll("a")).map((a) => a.getAttribute("href"));
    for (const href of ["/signup", "/forgot", "/activate", "/terms", "/privacy"]) expect(hrefs).toContain(href);
  });

  it("the sign-up page names account creation, shows the legal line and links back to sign-in", async () => {
    stubConfig("open");
    const { container } = render(<SignupScreen lang="${language}" brandName="Sample" />);
    await waitFor(() => screen.getByRole("heading", { name: ${es ? '"Cree su cuenta de Sample"' : '"Create your Sample account"'} }));
    const hrefs = Array.from(container.querySelectorAll("a")).map((a) => a.getAttribute("href"));
    for (const href of ["/login", "/terms", "/privacy"]) expect(hrefs).toContain(href);
  });

  it("an invite-only surface shows an invitation notice on sign-up, never a dead form", async () => {
    stubConfig("invite_only");
    const { container } = render(<SignupScreen lang="${language}" brandName="Sample" />);
    await waitFor(() => screen.getByTestId("invite-only"));
    expect(container.querySelector("form")).toBeNull();
  });

  it("the forgot page asks for an email address and links back to sign-in", () => {
    stubConfig("open");
    const { container } = render(<ForgotPasswordScreen lang="${language}" />);
    expect(container.querySelector('input[type="email"]')).not.toBeNull();
    expect(container.querySelector('a[href="/login"]')).not.toBeNull();
  });
});
`;
}

function dashboardLayoutTsx(): string {
  return `import type * as React from "react";
import { RequireSession } from "@fp/product-shell";

export default function DashboardLayout({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <section>
      <header>
        <nav aria-label="Product" />
      </header>
      <RequireSession>{children}</RequireSession>
    </section>
  );
}
`;
}

const DASHBOARD_PAGE = `export default function DashboardPage(): React.JSX.Element {
  return (
    <main>
      <p>The dashboard is built by the feature plans.</p>
    </main>
  );
}
`;

/** Creates apps/<slug> (see section 5.2). Never overwrites a file that exists and is not managed: it lists it under kept. */
export function writeStarter(options: StarterOptions): StarterResult {
  const { repoRoot, slug, title, language } = options;
  const created: string[] = [];
  const kept: string[] = [];
  const appDir = path.join(repoRoot, "apps", slug);
  const themeKey = `${slug}.theme`;
  const key = slugConst(slug);
  const place = (rel: string, content: string, managed = false): void => {
    placeFile(path.join(appDir, rel), content, managed, repoRoot, created, kept);
  };
  place("package.json", packageJson(slug));
  place("tsconfig.json", TSCONFIG);
  place("next.config.mjs", NEXT_CONFIG);
  place("next-env.d.ts", NEXT_ENV_DTS);
  place("src/routes.ts", routesTs(slug, key));
  place("src/brand-assets.ts", BRAND_ASSETS);
  place("src/app/Header.tsx", headerTsx(themeKey));
  place("src/app/layout.tsx", layoutTsx(slug, themeKey, language));
  place("src/app/page.tsx", wrapManaged(homeTsx()), true);
  place("src/app/about/page.tsx", wrapManaged(docTsx("About", title)), true);
  place("src/app/privacy/page.tsx", wrapManaged(docTsx("Privacy", title)), true);
  place("src/app/terms/page.tsx", wrapManaged(docTsx("Terms", title)), true);
  place("src/app/login/page.tsx", authPageTsx("Login", language));
  place("src/app/signup/page.tsx", authPageTsx("Signup", language));
  place("src/app/forgot/page.tsx", recoveryPageTsx("ForgotPasswordScreen", language));
  place("src/app/reset/page.tsx", recoveryPageTsx("ResetPasswordScreen", language));
  place("src/app/activate/page.tsx", recoveryPageTsx("ConfirmEmailScreen", language));
  place("src/app/signin/link/page.tsx", linkPageTsx(language));
  place("test/auth-pages.test.tsx", authPagesTest(slug, language));
  place("src/app/dashboard/layout.tsx", dashboardLayoutTsx());
  place("src/app/dashboard/page.tsx", DASHBOARD_PAGE);
  const fontsOpt = options.fontsDir ?? path.join("apps", "web", "public", "fonts");
  const fontsDir = path.isAbsolute(fontsOpt) ? fontsOpt : path.join(repoRoot, fontsOpt);
  let names: string[] = [];
  try {
    names = readdirSync(fontsDir);
  } catch {
    names = [];
  }
  const destDir = path.join(appDir, "public", "fonts");
  for (const family of FONT_FAMILIES) {
    const files = names
      .filter((name) => name.startsWith(`${family}-`) && name.endsWith(".woff2"))
      .sort();
    if (files.length === 0) {
      kept.push(repoPath(repoRoot, path.join(destDir, `${family}.woff2`)));
      continue;
    }
    for (const file of files) {
      const dest = path.join(destDir, file);
      if (existsSync(dest)) continue;
      mkdirSync(destDir, { recursive: true });
      copyFileSync(path.join(fontsDir, file), dest);
      created.push(repoPath(repoRoot, dest));
    }
  }
  return { created, kept };
}
