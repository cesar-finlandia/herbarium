// @vitest-environment jsdom
// Authentication pages of herbarium: scaffolded by the starter. Run from the repository root:
// npx vitest run apps/herbarium/test/auth-pages.test.tsx
import * as React from "react";
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { ForgotPasswordScreen, LoginScreen, SignupScreen } from "@fp/product-shell";

const APP = path.join("apps", "herbarium", "src", "app");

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

describe("herbarium authentication pages", () => {
  it("every page the sign-in, sign-up, forgot, reset and confirmation screens link to exists on this surface", () => {
    for (const route of ["login", "signup", "forgot", "reset", "activate", "signin/link", "terms", "privacy"]) {
      expect(fs.existsSync(path.join(APP, route, "page.tsx")), route).toBe(true);
    }
  });

  it("the sign-in page speaks the product language and links its siblings", async () => {
    stubConfig("open");
    const { container } = render(<LoginScreen lang="en" brandName="Sample" />);
    await waitFor(() => screen.getByRole("heading", { name: "Sign in to Sample" }));
    const hrefs = Array.from(container.querySelectorAll("a")).map((a) => a.getAttribute("href"));
    for (const href of ["/signup", "/forgot", "/activate", "/terms", "/privacy"]) expect(hrefs).toContain(href);
  });

  it("the sign-up page names account creation, shows the legal line and links back to sign-in", async () => {
    stubConfig("open");
    const { container } = render(<SignupScreen lang="en" brandName="Sample" />);
    await waitFor(() => screen.getByRole("heading", { name: "Create your Sample account" }));
    const hrefs = Array.from(container.querySelectorAll("a")).map((a) => a.getAttribute("href"));
    for (const href of ["/login", "/terms", "/privacy"]) expect(hrefs).toContain(href);
  });

  it("an invite-only surface shows an invitation notice on sign-up, never a dead form", async () => {
    stubConfig("invite_only");
    const { container } = render(<SignupScreen lang="en" brandName="Sample" />);
    await waitFor(() => screen.getByTestId("invite-only"));
    expect(container.querySelector("form")).toBeNull();
  });

  it("the forgot page asks for an email address and links back to sign-in", () => {
    stubConfig("open");
    const { container } = render(<ForgotPasswordScreen lang="en" />);
    expect(container.querySelector('input[type="email"]')).not.toBeNull();
    expect(container.querySelector('a[href="/login"]')).not.toBeNull();
  });
});
