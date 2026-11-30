// Run from the repository root:
// pnpm product verify vitest apps/herbarium/test/web-settings-page.test.tsx --expect 4
// @vitest-environment jsdom
import "fake-indexeddb/auto";
import * as React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { AiPort, ModuleHost } from "@fp/contract";
import { err, makeError } from "@fp/kernel";
import {
  contract as workspaceContract,
} from "../../../products/herbarium/modules/workspace/contract/index.js";
import { createBaseContext } from "../src/host/base-context.js";
import { createBrowserHost } from "../src/host/browser-host.js";
import { openDeviceDb } from "../src/host/device-db.js";
import Page from "../src/web-settings-page.js";

afterEach(() => {
  cleanup();
});

function offlineAi(): AiPort {
  const unavailable = () =>
    err(
      makeError({
        class: "upstream_unavailable",
        code: "module.unavailable",
        userMessage: "The cloud is not reachable.",
        operatorDetail: "settings page test: no model",
        retryable: true,
      }),
    );
  return { call: async () => unavailable(), tool: async () => unavailable() };
}

async function testEnv(name: string, seedDayLog: boolean) {
  const store = await openDeviceDb(indexedDB, `herbarium-test-settings-${name}`);
  const host: ModuleHost = createBrowserHost({
    base: createBaseContext({
      tenantId: "device",
      principalId: "test-gardener",
      db: store.db,
      files: store.files,
      ai: offlineAi(),
      config: {},
    }),
    fetcher: (async () => Response.json({ status: "ok", value: null })) as typeof fetch,
    origin: "https://herbarium.test",
  });
  if (seedDayLog) {
    const client = host.client("web", workspaceContract);
    const started = await client.start_day_log({
      opId: `op-seed-${name}`,
      name: "Valley walk",
      day: "2026-11-24T09:00:00.000Z",
    });
    if (started.status !== "ok") throw new Error("seed day-log failed");
  }
  return { store, host };
}

describe("herbarium settings and account screen", () => {
  it("changing the lane saves and shows the new value", async () => {
    const { store, host } = await testEnv("lane", false);
    try {
      render(<Page params={{}} deps={{ host }} />);
      const lane = (await screen.findByLabelText("Default lane", {}, {
        timeout: 8000,
      })) as unknown as {
        [key: string]: unknown;
      };
      expect(lane["value"]).toBe("prefer_on_device");
      fireEvent.change(lane as unknown as Element, { target: { value: "only_on_device" } });
      fireEvent.click(await screen.findByText("Save the settings"));
      expect(
        await screen.findByText("The settings were saved.", {}, { timeout: 8000 }),
      ).not.toBeNull();
      const saved = (await screen.findByLabelText("Default lane", {}, {
        timeout: 8000,
      })) as unknown as { [key: string]: unknown };
      expect(saved["value"]).toBe("only_on_device");
    } finally {
      store.close();
    }
  });

  it("the deletion button stays disabled until the phrase is typed", async () => {
    const { store, host } = await testEnv("deletion", false);
    try {
      render(<Page params={{}} deps={{ host }} />);
      const removeButtons = await screen.findAllByRole(
        "button",
        { name: "Delete the account" },
        { timeout: 8000 },
      );
      fireEvent.click(removeButtons[0]);
      const confirm = (await screen.findByText("Delete my account", {}, {
        timeout: 8000,
      })) as HTMLButtonElement;
      expect(confirm.disabled).toBe(true);
      const phrase = await screen.findByLabelText(
        "Delete the account",
        { selector: "input" },
        { timeout: 8000 },
      );
      fireEvent.change(phrase, { target: { value: "DELETE MY ACCOUN" } });
      expect((confirm as HTMLButtonElement).disabled).toBe(true);
      fireEvent.change(phrase, { target: { value: "DELETE MY ACCOUNT" } });
      expect((confirm as HTMLButtonElement).disabled).toBe(false);
    } finally {
      store.close();
    }
  });

  it("an export shows the file name and the empty fields", async () => {
    const { store, host } = await testEnv("export", true);
    try {
      render(<Page params={{}} deps={{ host }} />);
      fireEvent.click(
        await screen.findByText("Export as Darwin Core", {}, { timeout: 8000 }),
      );
      expect(
        await screen.findByText("The export is ready.", {}, { timeout: 8000 }),
      ).not.toBeNull();
      expect(await screen.findByText(/exports\//, {}, { timeout: 8000 })).not.toBeNull();
      expect(await screen.findByText("occurrenceID", {}, { timeout: 8000 })).not.toBeNull();
    } finally {
      store.close();
    }
  });
});

describe("settings export buttons", () => {
  it("the export pair sits in a wrapping row, never clipped at one hand", async () => {
    // Walk defect W-02 (WU-E2E-07): the adjacent buttons never wrapped (JSX
    // drops the whitespace between them), so at 390 px the pair clipped its
    // card. jsdom has no layout, so the test pins the wrapping row structure.
    const { store, host } = await testEnv("wrap", true);
    try {
      render(<Page params={{}} deps={{ host }} />);
      const pack = await screen.findByRole("button", { name: "Export as a record pack" }, { timeout: 8000 });
      const darwin = await screen.findByRole("button", { name: "Export as Darwin Core" }, { timeout: 8000 });
      expect(pack.parentElement).not.toBeNull();
      expect(darwin.parentElement).toBe(pack.parentElement);
      expect(pack.parentElement!.className).toContain("hb-actions");
    } finally {
      store.close();
    }
  });
});
