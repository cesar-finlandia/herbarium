import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ConfirmEmailScreen, ForgotPasswordScreen, LoginScreen, ResetPasswordScreen, ShellHeader, SignupScreen } from "./index.js";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

function stub(config: Record<string, unknown>, extra: Record<string, (body: unknown) => { status: number; body: unknown }> = {}): string[] {
  const seen: string[] = [];
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    seen.push((init?.method ?? "GET") + " " + url);
    if (url.endsWith("/v1/login/config")) {
      return new Response(JSON.stringify(config), { status: 200, headers: { "content-type": "application/json" } });
    }
    for (const [suffix, handler] of Object.entries(extra)) {
      if (url.endsWith(suffix)) {
        const r = handler(init?.body === undefined ? undefined : JSON.parse(String(init.body)));
        return new Response(JSON.stringify(r.body), { status: r.status, headers: { "content-type": "application/json" } });
      }
    }
    return new Response("{}", { status: 404 });
  });
  return seen;
}

const OPEN = {
  brandName: "Sample",
  supportUrl: "https://support.example.test",
  termsUrl: "/terms",
  privacyUrl: "/privacy",
  signUp: "open",
  methods: { email: true, passkey: false, google: true, password: true },
  passwordMinLength: 8,
  operator: false,
};

describe("the shell screens", () => {
  it("LoginScreen offers Google, the password form, the legal line and the sibling pages of a product that has them", async () => {
    stub(OPEN);
    const { container } = render(<LoginScreen brandName="Sample" />);
    await waitFor(() => screen.getByRole("button", { name: "Continue with Google" }));
    screen.getByLabelText(/^Password/);
    const hrefs = Array.from(container.querySelectorAll("a")).map((a) => a.getAttribute("href"));
    for (const href of ["/signup", "/forgot", "/activate", "/terms", "/privacy"]) expect(hrefs).toContain(href);
  });

  it("LoginScreen shows no sign-up link on an invite-only surface", async () => {
    stub({ ...OPEN, signUp: "invite_only" });
    render(<LoginScreen brandName="Sample" />);
    await waitFor(() => screen.getByRole("button", { name: "Continue with Google" }));
    expect(screen.queryByRole("link", { name: "Create an account" })).toBeNull();
  });

  it("LoginScreen without the password method shows no password field and no forgot link", async () => {
    stub({ ...OPEN, methods: { email: true, passkey: false, google: false } });
    const { container } = render(<LoginScreen brandName="Sample" />);
    await waitFor(() => screen.getByLabelText(/Email address/));
    expect(container.querySelector('input[type="password"]')).toBeNull();
    expect(screen.queryByRole("link", { name: "Forgot your password?" })).toBeNull();
  });

  it("SignupScreen names account creation, in the product language, over the same backend", async () => {
    const seen = stub(OPEN);
    render(<SignupScreen brandName="Sample" lang="es" />);
    await waitFor(() => screen.getByRole("heading", { name: "Cree su cuenta de Sample" }));
    expect(seen).toContain("GET /v1/login/config");
    expect(screen.getByRole("link", { name: "Ingresar" }).getAttribute("href")).toBe("/login");
  });

  it("SignupScreen on an invite-only surface is an honest notice, not a dead form", async () => {
    stub({ ...OPEN, signUp: "invite_only" });
    const { container } = render(<SignupScreen brandName="Sample" />);
    await waitFor(() => screen.getByTestId("invite-only"));
    expect(container.querySelector("form")).toBeNull();
    expect(container.querySelector("input")).toBeNull();
  });

  it("SignupScreen posts the sign-up to the shell's login base and moves to the confirmation code", async () => {
    const seen = stub(OPEN, { "/v1/login/password/signup": () => ({ status: 200, body: { accepted: true, resendAfterSeconds: 60 } }) });
    render(<SignupScreen brandName="Sample" />);
    await waitFor(() => screen.getByRole("button", { name: "Create account" }));
    fireEvent.change(screen.getByLabelText(/Email address/), { target: { value: "ana@example.com" } });
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: "a long passphrase" } });
    fireEvent.change(screen.getByLabelText(/Repeat the password/), { target: { value: "a long passphrase" } });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => screen.getByRole("heading", { level: 2, name: "Confirm your email address" }));
    expect(seen).toContain("POST /v1/login/password/signup");
  });

  it("the recovery screens render their forms with the sibling links", () => {
    stub(OPEN);
    const a = render(<ForgotPasswordScreen />);
    expect(a.container.querySelector('input[type="email"]')).not.toBeNull();
    expect(a.container.querySelector('a[href="/login"]')).not.toBeNull();
    a.unmount();
    const b = render(<ConfirmEmailScreen />);
    expect(b.container.querySelector('a[href="/login"]')).not.toBeNull();
    b.unmount();
    window.history.replaceState(null, "", "/reset#t=tok");
    render(<ResetPasswordScreen />);
  });

  it("the header's Sign up goes to /signup unless the product says otherwise", () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    const a = render(<ShellHeader brandName="Sample" logoSrc="/l.svg" nav={[]} signedIn={false} themeStorageKey="t.theme" />);
    fireEvent.click(screen.getByText("Sign up"));
    expect(assign).toHaveBeenCalledWith("/signup");
    a.unmount();
    render(<ShellHeader brandName="Sample" logoSrc="/l.svg" nav={[]} signedIn={false} themeStorageKey="t.theme" signUpHref="/join" />);
    fireEvent.click(screen.getByText("Sign up"));
    expect(assign).toHaveBeenLastCalledWith("/join");
  });
});
