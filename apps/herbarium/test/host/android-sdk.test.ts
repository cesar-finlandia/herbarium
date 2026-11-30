// Android model adapter of herbarium: the hybrid calls go through the Android plugin
// inside the app. The plugin is a fake object here (the app is the external party).
// Run from the repository root: pnpm product verify vitest apps/herbarium/test/host/android-sdk.test.ts --expect 4
import { describe, expect, it } from "vitest";
import { createAndroidSdk } from "../../src/host/android-sdk.js";
import type { AndroidHybridPlugin } from "../../src/host/android-sdk.js";

function pluginOf(overrides: Partial<AndroidHybridPlugin>): AndroidHybridPlugin {
  return {
    status: async () => "available",
    generate: async () => ({
      ok: true,
      answer: { text: "sage", inferenceSource: "ON_DEVICE", inputTokens: 1, outputTokens: 2 },
    }),
    ...overrides,
  };
}

describe("herbarium Android model adapter", () => {
  it("the status words map one to one", async () => {
    for (const status of ["available", "downloadable", "downloading", "unavailable"] as const) {
      const sdk = createAndroidSdk(pluginOf({ status: async () => status }));
      expect(await sdk.availability()).toBe(status);
    }
  });

  it("a request with two images sends the first only", async () => {
    let seen: unknown = null;
    const sdk = createAndroidSdk(
      pluginOf({
        generate: async (request) => {
          seen = request;
          return { ok: true, answer: { text: "sage", inferenceSource: "ON_DEVICE", inputTokens: 1, outputTokens: 2 } };
        },
      }),
    );
    const answer = await sdk.generate("ONLY_ON_DEVICE", "gemini-test", {
      prompt: "identify",
      images: [
        { mimeType: "image/jpeg", base64: "AQI=" },
        { mimeType: "image/png", base64: "Aw==" },
      ],
      responseSchemaJson: null,
      maxOutputTokens: 600,
    });
    expect(answer.text).toBe("sage");
    expect(seen).toMatchObject({
      mode: "ONLY_ON_DEVICE",
      cloudModel: "gemini-test",
      prompt: "identify",
      image: { mimeType: "image/jpeg", base64: "AQI=" },
      maxOutputTokens: 600,
    });
  });

  it("a failure code throws lane.<code>", async () => {
    const sdk = createAndroidSdk(pluginOf({ generate: async () => ({ ok: false, code: "quota" }) }));
    await expect(
      sdk.generate("ONLY_IN_CLOUD", "gemini-test", { prompt: "x", images: [], responseSchemaJson: null, maxOutputTokens: 10 }),
    ).rejects.toThrow("lane.quota");
  });

  it("a schema text is appended to the prompt", async () => {
    let seen: unknown = null;
    const sdk = createAndroidSdk(
      pluginOf({
        generate: async (request) => {
          seen = request;
          return { ok: true, answer: { text: "{}", inferenceSource: "IN_CLOUD", inputTokens: 1, outputTokens: 2 } };
        },
      }),
    );
    await sdk.generate("ONLY_IN_CLOUD", "gemini-test", {
      prompt: "identify",
      images: [],
      responseSchemaJson: '{"type":"object"}',
      maxOutputTokens: 600,
    });
    expect(seen).toMatchObject({ prompt: 'identify\n\n{"type":"object"}', image: null });
  });
});
