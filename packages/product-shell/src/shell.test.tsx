import * as React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, fireEvent, waitFor } from "@testing-library/react";
import { ShellHeader } from "./ShellHeader.js";
import { LoginScreen } from "./LoginScreen.js";

const NAV = [
  { label: "Features", href: "/features" },
  { label: "Pricing", href: "/pricing" },
];
const KEY = "sample-product.theme";

function focusableIn(header: Element): Element[] {
  return [...header.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])')];
}

describe("shell", () => {
  it("the header shows Log in and Sign up when signed out", () => {
    window.localStorage.removeItem(KEY);
    document.documentElement.setAttribute("data-theme", "light");
    const { getByText, queryByText, container } = render(
      <ShellHeader brandName="Sample" logoSrc="/brand/logo-mark.svg" nav={NAV} signedIn={false} themeStorageKey={KEY} />,
    );
    expect(getByText("Log in").tagName).toBe("A");
    expect(getByText("Sign up").tagName).toBe("BUTTON");
    expect(queryByText("Dashboard")).toBeNull();
    expect(queryByText("Log out")).toBeNull();
    fireEvent.click(container.querySelector("[data-theme-toggle]") as Element);
    expect(window.localStorage.getItem(KEY)).toBe("dark");
  });

  it("it shows Dashboard and Log out when signed in", () => {
    const { getByText, queryByText } = render(
      <ShellHeader brandName="Sample" logoSrc="/brand/logo-mark.svg" nav={NAV} signedIn themeStorageKey={KEY} />,
    );
    expect(getByText("Dashboard")).not.toBeNull();
    expect(getByText("Log out")).not.toBeNull();
    expect(queryByText("Log in")).toBeNull();
    expect(queryByText("Sign up")).toBeNull();
  });

  it("the toggle is the last focusable element in the header", () => {
    const { container } = render(
      <ShellHeader brandName="Sample" logoSrc="/brand/logo-mark.svg" nav={NAV} signedIn={false} themeStorageKey={KEY} />,
    );
    const header = container.querySelector("header") as Element;
    const focusable = focusableIn(header);
    expect(focusable.length).toBeGreaterThan(0);
    const last = focusable[focusable.length - 1];
    expect(last.hasAttribute("data-theme-toggle")).toBe(true);
  });

  it("LoginScreen renders the module's sign-in form with an email field and a code-less first screen", async () => {
    vi.stubGlobal(
      "fetch",
      async (input: string | URL | Request): Promise<Response> => {
        if (String(input).endsWith("/v1/login/config")) {
          return new Response(
            JSON.stringify({
              brandName: "Sample",
              supportUrl: "https://support.example.test",
              methods: { email: true, passkey: false, google: false },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response("{}", { status: 404 });
      },
    );
    try {
      const { getByLabelText, container } = render(<LoginScreen />);
      await waitFor(() => expect(getByLabelText(/Email address/)).not.toBeNull());
      expect(container.querySelector('input[type="password"]')).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
