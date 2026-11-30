// apps/herbarium/src/host/ai-port.test.ts — the model port attaches the
// photographs the workspace prompts name (DP-UI-DASHBOARD C-012: the photo
// pattern never matched `Photograph: photo:<ref>`, so no photo bytes ever
// reached either lane and every extraction answered "unseen").
import { describe, expect, it, vi } from "vitest";
import { ok } from "@fp/kernel";
import type { CallRecord } from "@fp/hybrid-inference";
import type { HybridClient, ModelRequest } from "@fp/hybrid-inference";
import { createAiPort } from "./ai-port.js";

const RECORD: CallRecord = {
  id: "call-1",
  purpose: "extractor",
  modeRequested: "ONLY_IN_CLOUD",
  modeApplied: "ONLY_IN_CLOUD",
  lane: "cloud",
  cloudModel: "test-model",
  startedAt: "2026-11-26T00:00:00.000Z",
  durationMs: 1,
  inputTokens: 10,
  outputTokens: 5,
  forcedLocal: false,
  costMicros: 0,
};

function depsFor(seen: ModelRequest[]) {
  const client = {
    setMode: vi.fn(),
    state: vi.fn(),
    onLaneChange: vi.fn(() => () => undefined),
    call: vi.fn(async (request: ModelRequest) => {
      seen.push(request);
      return ok({ text: '{"traits":[]}', record: RECORD });
    }),
    stream: vi.fn(),
  } as unknown as HybridClient;
  return {
    client,
    sdk: { availability: vi.fn(async () => "available" as const) },
    photos: {
      get: vi.fn(async (ref: string) =>
        ref === "photo-1"
          ? { bytes: new Uint8Array([1, 2, 3]), mime: "image/png" as const }
          : null,
      ),
    },
    online: () => true,
    paused: () => false,
    maxImages: 6,
    now: () => "2026-11-26T00:00:00.000Z",
    cloudConfigured: () => true,
  };
}

const INSTRUCTIONS = [
  "You are reading one photograph of a plant for a field botanist.",
  "Photograph: photo:photo-1",
  "Organ shown: leaf.",
].join("\n");

describe("ai port photographs (C-012)", () => {
  it("attaches the photograph the workspace prompt names", async () => {
    const seen: ModelRequest[] = [];
    const port = createAiPort(depsFor(seen));
    const out = await port.call({
      role: "extractor@in_cloud",
      instructions: INSTRUCTIONS,
      untrusted: [],
      maxOutputTokens: 600,
    });
    expect(out.status).toBe("ok");
    expect(seen).toHaveLength(1);
    expect(seen[0].images).toHaveLength(1);
    expect(seen[0].images[0].mimeType).toBe("image/png");
    expect(seen[0].images[0].base64).toBe("AQID");
    expect(seen[0].prompt).not.toContain("photo:photo-1");
  });

  it("ignores prose that merely mentions photographs", async () => {
    const seen: ModelRequest[] = [];
    const port = createAiPort(depsFor(seen));
    await port.call({
      role: "extractor@in_cloud",
      instructions: "You are reading one photograph of a plant.",
      untrusted: [],
      maxOutputTokens: 600,
    });
    expect(seen).toHaveLength(1);
    expect(seen[0].images).toHaveLength(0);
  });

  it("caps attached photographs at maxImages", async () => {
    const seen: ModelRequest[] = [];
    const port = createAiPort({ ...depsFor(seen), maxImages: 0 });
    const out = await port.call({
      role: "extractor@in_cloud",
      instructions: INSTRUCTIONS,
      untrusted: [],
      maxOutputTokens: 600,
    });
    expect(out.status).toBe("ok");
    expect(seen[0].images).toHaveLength(0);
  });
});
