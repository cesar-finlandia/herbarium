import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it, expect } from "vitest";
import { writeStarter } from "./starter.js";

const SLUG = "sample-product";

function scaffold(language: "en" | "es"): string {
  const repoRoot = mkdtempSync(path.join(tmpdir(), "starter-auth-"));
  writeStarter({ repoRoot, slug: SLUG, title: "Sample", language, fontsDir: mkdtempSync(path.join(tmpdir(), "starter-fonts-")) });
  return path.join(repoRoot, "apps", SLUG);
}

function read(appDir: string, rel: string): string {
  return readFileSync(path.join(appDir, rel), "utf8");
}

describe("the starter scaffolds the whole authentication surface", () => {
  it("creates /login, /signup, /forgot, /reset, /activate and the link landing, so no link of the screens is dead (R8)", () => {
    const app = scaffold("en");
    for (const rel of [
      "src/app/login/page.tsx",
      "src/app/signup/page.tsx",
      "src/app/forgot/page.tsx",
      "src/app/reset/page.tsx",
      "src/app/activate/page.tsx",
      "src/app/signin/link/page.tsx",
      "src/app/privacy/page.tsx",
      "src/app/terms/page.tsx",
    ]) {
      expect(existsSync(path.join(app, rel)), rel).toBe(true);
    }
  });

  it("the sign-in and sign-up pages are the module's screens in the product language and forward only same-origin return paths", () => {
    const en = scaffold("en");
    const login = read(en, "src/app/login/page.tsx");
    expect(login).toContain("LoginScreen");
    expect(login).toContain('lang="en"');
    expect(login).toContain('raw.startsWith("/") && !raw.startsWith("//")');
    const signup = read(en, "src/app/signup/page.tsx");
    expect(signup).toContain("SignupScreen");
    expect(signup).not.toContain("LoginScreen");
    const es = scaffold("es");
    expect(read(es, "src/app/login/page.tsx")).toContain('lang="es"');
    expect(read(es, "src/app/signup/page.tsx")).toContain('lang="es"');
    expect(read(es, "src/app/forgot/page.tsx")).toContain('lang="es"');
    expect(read(es, "src/app/signin/link/page.tsx")).toContain('lang="es"');
  });

  it("the recovery pages are the shell's screens", () => {
    const app = scaffold("en");
    expect(read(app, "src/app/forgot/page.tsx")).toContain("ForgotPasswordScreen");
    expect(read(app, "src/app/reset/page.tsx")).toContain("ResetPasswordScreen");
    expect(read(app, "src/app/activate/page.tsx")).toContain("ConfirmEmailScreen");
  });

  it("the link landing passes the full set of sibling links", () => {
    const link = read(scaffold("en"), "src/app/signin/link/page.tsx");
    expect(link).toContain("LinkLandingHost");
    expect(link).toContain("DEFAULT_AUTH_LINKS");
  });

  it("routes.ts lists every authentication route", () => {
    const routes = read(scaffold("en"), "src/routes.ts");
    for (const route of ["/login", "/signup", "/forgot", "/reset", "/activate", "/signin/link"]) expect(routes).toContain(route);
  });

  it("the app proxies the Microsoft callback next to the Google one", () => {
    const next = read(scaffold("en"), "next.config.mjs");
    expect(next).toContain("/signin/google/callback");
    expect(next).toContain("/signin/microsoft/callback");
  });

  it("it scaffolds the product's own authentication test, with the product slug and language", () => {
    const en = read(scaffold("en"), "test/auth-pages.test.tsx");
    expect(en).toContain("npx vitest run apps/sample-product/test/auth-pages.test.tsx");
    expect(en).toContain('"Sign in to Sample"');
    expect(en).toContain('"Create your Sample account"');
    expect(en).toContain("invite-only");
    const es = read(scaffold("es"), "test/auth-pages.test.tsx");
    expect(es).toContain('"Ingresar a Sample"');
    expect(es).toContain('"Cree su cuenta de Sample"');
  });

  it("a second call keeps what exists and creates nothing new", () => {
    const repoRoot = mkdtempSync(path.join(tmpdir(), "starter-auth-"));
    const options = { repoRoot, slug: SLUG, title: "Sample", language: "en" as const, fontsDir: mkdtempSync(path.join(tmpdir(), "starter-fonts-")) };
    writeStarter(options);
    expect(writeStarter(options).created).toEqual([]);
  });
});
