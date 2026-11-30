// Run from the repository root:
// pnpm product verify vitest apps/herbarium/test/web-shell-components.test.tsx --expect 4
// @vitest-environment jsdom
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { InstallPrompt } from "../src/web-shell-install-prompt.js";
import { ShellRegister } from "../src/web-shell-register.js";
import { GET } from "../src/web-shell-worker.js";
import { SPECIES_FALLBACK_DOCUMENT, SHELL_CACHE } from "../src/web-shell-sw-plan.js";

afterEach(() => {
  cleanup();
});

describe("herbarium installable offline shell screen", () => {
  it("the prompt installs the shell when the browser offers it", async () => {
    render(<InstallPrompt />);
    expect(screen.queryByText("Install Herbarium")).toBeNull();
    const prompt = vi.fn().mockResolvedValue(undefined);
    const offer = new Event("beforeinstallprompt", { cancelable: true });
    (offer as unknown as Record<string, unknown>)["prompt"] = prompt;
    window.dispatchEvent(offer);
    fireEvent.click(await screen.findByText("Install Herbarium"));
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(
      await screen.findByText("Herbarium is installed and works offline."),
    ).not.toBeNull();
  });

  it("the worker serves the shell with the network off", async () => {
    const response = await GET();
    expect(response.headers.get("content-type")).toContain("text/javascript");
    const text = await response.text();
    expect(text).toContain(SHELL_CACHE);
    expect(text).toContain("/dashboard/flora");
    expect(text).toContain("caches.match");
    expect(text).toContain("/api/");
    expect(text).toContain("/catalog/");
  });
});

describe("herbarium shell registration and results fallback (F-43-47)", () => {
  it("the worker falls back to the cached Flora shell for plant card navigations", async () => {
    const text = await (await GET()).text();
    expect(text).toContain(SPECIES_FALLBACK_DOCUMENT);
    expect(text).toContain("FALLBACK_PREFIX");
    expect(text).toContain('mode === "navigate"');
    expect(text).toContain("clients.claim");
  });

  it("the registration renders nothing and registers /sw.js once", async () => {
    const register = vi.fn().mockResolvedValue(undefined);
    const holder = navigator as unknown as Record<string, unknown>;
    const previous = holder["serviceWorker"];
    holder["serviceWorker"] = { register };
    try {
      const { container } = render(<ShellRegister />);
      expect(container.innerHTML).toBe("");
      expect(register).toHaveBeenCalledTimes(1);
      expect(register).toHaveBeenCalledWith("/sw.js");
    } finally {
      if (previous === undefined) delete holder["serviceWorker"];
      else holder["serviceWorker"] = previous;
    }
  });
});
