// @vitest-environment jsdom
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
// The shell renders the lockup and the toggle, and no app-wide How it works button (DP-UI WU-UI-03:
// each page owns its guide; the guides arrive with DP-UI-DASHBOARD WU-DASH-10, so no button is drawn).
// Rendered with react-dom (no new test dependency: @testing-library/react is not linked in this tree).
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { AppShell } from "./AppShell";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("herbarium shell", () => {
  it("shell renders the lockup and the toggle, and no app-wide How it works button", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(<AppShell pathname="/dashboard" />);
    });
    expect(host.textContent ?? "").toContain("Herbarium");
    expect(host.querySelector('button[role="switch"][aria-label="Dark mode"]')).not.toBeNull();
    const buttons = Array.from(host.querySelectorAll("button"));
    expect(buttons.some((button) => button.textContent === "How it works")).toBe(false);
    await act(async () => {
      root.unmount();
    });
  });

  it("the shell signs out through the handler the dashboard passes", async () => {
    let signedOut = 0;
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(<AppShell pathname="/dashboard/finds" userName="Ada" onSignOut={() => { signedOut += 1; }} />);
    });
    const logout = Array.from(host.querySelectorAll("button")).find((button) => button.textContent === "Sign out");
    expect(logout).not.toBeUndefined();
    // The craft render audit (CRF): the control must not wear the browser's own
    // face or font, so it inherits the product type and drops the native chrome.
    expect(logout?.style.fontFamily).toBe("inherit");
    expect(logout?.style.borderStyle).toBe("none");
    expect(logout?.style.background).toBe("transparent");
    await act(async () => {
      logout?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(signedOut).toBe(1);
    await act(async () => {
      root.unmount();
    });
  });
});

