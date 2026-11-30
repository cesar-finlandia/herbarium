import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it, expect } from "vitest";
import { writeStarter } from "./starter.js";

const SLUG = "sample-product";

function makeRepo(): string {
  return mkdtempSync(path.join(tmpdir(), "tikit-starter-"));
}

function makeFontsDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "tikit-fonts-"));
  writeFileSync(path.join(dir, "archivo-var-latin.woff2"), "fake-archivo");
  writeFileSync(path.join(dir, "inter-var-latin.woff2"), "fake-inter");
  writeFileSync(path.join(dir, "notes.txt"), "not a font");
  return dir;
}

function recomputedHash(text: string): string | null {
  const firstLine = (text.split("\n", 1)[0] ?? "").replace(/\r$/, "");
  const match = /^\/\/ @studio-managed v1 sha256:([0-9a-f]{64})$/.exec(firstLine);
  if (match === null) return null;
  const firstNl = text.indexOf("\n");
  const body = (firstNl === -1 ? "" : text.slice(firstNl + 1)).replaceAll("\r\n", "\n");
  return createHash("sha256").update(body, "utf8").digest("hex") === match[1] ? match[1] : null;
}

describe("writeStarter", () => {
  it("creates every file of section 5.2", () => {
    const repoRoot = makeRepo();
    const result = writeStarter({ repoRoot, slug: SLUG, title: "Sample", language: "en", fontsDir: makeFontsDir() });
    const expected = [
      `apps/${SLUG}/package.json`,
      `apps/${SLUG}/tsconfig.json`,
      `apps/${SLUG}/next.config.mjs`,
      `apps/${SLUG}/next-env.d.ts`,
      `apps/${SLUG}/src/routes.ts`,
      `apps/${SLUG}/src/brand-assets.ts`,
      `apps/${SLUG}/src/app/Header.tsx`,
      `apps/${SLUG}/src/app/layout.tsx`,
      `apps/${SLUG}/src/app/page.tsx`,
      `apps/${SLUG}/src/app/about/page.tsx`,
      `apps/${SLUG}/src/app/privacy/page.tsx`,
      `apps/${SLUG}/src/app/terms/page.tsx`,
      `apps/${SLUG}/src/app/login/page.tsx`,
      `apps/${SLUG}/src/app/signin/link/page.tsx`,
      `apps/${SLUG}/src/app/dashboard/layout.tsx`,
      `apps/${SLUG}/src/app/dashboard/page.tsx`,
      `apps/${SLUG}/public/fonts/archivo-var-latin.woff2`,
      `apps/${SLUG}/public/fonts/inter-var-latin.woff2`,
    ];
    for (const rel of expected) {
      expect(result.created, rel).toContain(rel);
    }
    expect(result.kept.filter((p) => !p.endsWith(".woff2"))).toEqual([]);
    const pkg = JSON.parse(readFileSync(path.join(repoRoot, "apps", SLUG, "package.json"), "utf8")) as {
      name: string;
      dependencies: Record<string, string>;
    };
    expect(pkg.name).toBe(SLUG);
    expect(pkg.dependencies["@fp/product-shell"]).toBe("workspace:*");
    const header = readFileSync(path.join(repoRoot, "apps", SLUG, "src/app/Header.tsx"), "utf8");
    expect(header).toContain(`themeStorageKey="${SLUG}.theme"`);
    const layout = readFileSync(path.join(repoRoot, "apps", SLUG, "src/app/layout.tsx"), "utf8");
    expect(layout).toContain(`themeInitScript("${SLUG}.theme")`);
    expect(layout).toContain('id="main"');
    const dashboard = readFileSync(
      path.join(repoRoot, "apps", SLUG, "src/app/dashboard/page.tsx"),
      "utf8",
    );
    expect(dashboard).toContain("The dashboard is built by the feature plans.");
  });

  it("the four Studio pages start with a valid managed header", () => {
    const repoRoot = makeRepo();
    writeStarter({ repoRoot, slug: SLUG, title: "Sample", language: "es", fontsDir: makeFontsDir() });
    for (const page of ["page", "about/page", "privacy/page", "terms/page"]) {
      const text = readFileSync(path.join(repoRoot, "apps", SLUG, "src/app", `${page}.tsx`), "utf8");
      expect(recomputedHash(text), page).not.toBeNull();
    }
    const layout = readFileSync(path.join(repoRoot, "apps", SLUG, "src/app/layout.tsx"), "utf8");
    expect(layout).toContain('lang="es"');
  });

  it("a second call creates nothing", () => {
    const repoRoot = makeRepo();
    const options = { repoRoot, slug: SLUG, title: "Sample", language: "en" as const, fontsDir: makeFontsDir() };
    writeStarter(options);
    const second = writeStarter(options);
    expect(second.created).toEqual([]);
    expect(second.kept.filter((p) => !p.endsWith(".woff2"))).toEqual([]);
  });

  it("a page without a header is kept and reported", () => {
    const repoRoot = makeRepo();
    const fontsDir = makeFontsDir();
    const aboutDir = path.join(repoRoot, "apps", SLUG, "src/app/about");
    mkdirSync(aboutDir, { recursive: true });
    writeFileSync(path.join(aboutDir, "page.tsx"), "A person's hand-written page.\n");
    const result = writeStarter({ repoRoot, slug: SLUG, title: "Sample", language: "en", fontsDir });
    expect(result.kept).toContain(`apps/${SLUG}/src/app/about/page.tsx`);
    expect(readFileSync(path.join(aboutDir, "page.tsx"), "utf8")).toBe("A person's hand-written page.\n");
  });

  it("src/routes.ts lists /login, /signin/link and /dashboard", () => {
    const repoRoot = makeRepo();
    writeStarter({ repoRoot, slug: SLUG, title: "Sample", language: "en", fontsDir: makeFontsDir() });
    const routes = readFileSync(path.join(repoRoot, "apps", SLUG, "src/routes.ts"), "utf8");
    expect(routes).toContain("/login");
    expect(routes).toContain("/signin/link");
    expect(routes).toContain("/dashboard");
    expect(routes).toContain("SAMPLE_PRODUCT_ROUTES");
    const linkPage = readFileSync(path.join(repoRoot, "apps", SLUG, "src/app/signin/link/page.tsx"), "utf8");
    expect(linkPage).toContain("LinkLandingHost");
  });

  it("second consumer: two unrelated slugs get independent apps", () => {
    const repoRoot = makeRepo();
    const fontsDir = makeFontsDir();
    const base = { repoRoot, title: "Sample", language: "en" as const, fontsDir };
    const alpha = writeStarter({ ...base, slug: "alpha-sample" });
    const beta = writeStarter({ ...base, slug: "beta-sample" });
    expect(alpha.created.length).toBeGreaterThan(0);
    expect(beta.created.length).toBeGreaterThan(0);
    for (const rel of alpha.created) {
      if (rel.endsWith(".woff2")) continue;
      expect(rel.startsWith("apps/alpha-sample/")).toBe(true);
      const text = readFileSync(path.join(repoRoot, rel), "utf8");
      expect(text, rel).not.toContain("beta-sample");
    }
    for (const rel of beta.created) {
      if (rel.endsWith(".woff2")) continue;
      expect(rel.startsWith("apps/beta-sample/")).toBe(true);
      const text = readFileSync(path.join(repoRoot, rel), "utf8");
      expect(text, rel).not.toContain("alpha-sample");
    }
    const login = readFileSync(path.join(repoRoot, "apps", "alpha-sample", "src/app/login/page.tsx"), "utf8");
    expect(login).toContain("LoginScreen");
    const dashboardLayout = readFileSync(path.join(repoRoot, "apps", "alpha-sample", "src/app/dashboard/layout.tsx"), "utf8");
    expect(dashboardLayout).toContain("<RequireSession>");
  });
});
