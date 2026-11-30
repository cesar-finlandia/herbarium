// Model port of herbarium: every run call goes through one port that obeys the lane.
// A real createHybrid client runs over a scripted SDK (the SDK is the external service).
// Run from the repository root: pnpm product verify vitest apps/herbarium/test/host/ai-port.test.ts --expect 9
import { describe, expect, it } from "vitest";
import { createHybrid } from "@fp/hybrid-inference";
import type {
  DeviceAvailability,
  HybridClient,
  HybridSdk,
  LaneMode,
  ModelAnswer,
  ModelRequest,
} from "@fp/hybrid-inference";
import { createAiPort, parseRole } from "../../src/host/ai-port.js";

interface Scripted {
  sdk: HybridSdk;
  calls: { mode: LaneMode; request: ModelRequest }[];
}

const ANSWER: ModelAnswer = { text: "sage", inferenceSource: "ON_DEVICE", inputTokens: 10, outputTokens: 20 };

function scripted(availability: DeviceAvailability, answer: ModelAnswer): Scripted {
  const calls: { mode: LaneMode; request: ModelRequest }[] = [];
  const sdk: HybridSdk = {
    availability: async () => availability,
    generate: async (mode, _cloudModel, request) => {
      calls.push({ mode, request });
      return answer;
    },
    stream: async function* () {},
  };
  return { sdk, calls };
}

function testClient(sdk: HybridSdk): HybridClient {
  return createHybrid({
    sdk,
    initialMode: "PREFER_ON_DEVICE",
    remote: () => ({ model: "gemini-test", cloudPaused: false, limitedUseTokens: false, source: "default" }),
    caps: () => ({
      times: [],
      limits: { dailyCloudCalls: 1000, perMinuteCloudCalls: 100, runBudgetCalls: null },
      dayStart: "2026-11-24T00:00:00.000Z",
      runCalls: 0,
    }),
    rate: { inputMicrosPerMillion: 1000000, outputMicrosPerMillion: 2000000 },
    now: () => "2026-11-24T09:00:00.000Z",
    clock: () => 0,
    newId: () => "call-1",
    onRecord: () => {},
  });
}

function photosOf(entries: Record<string, { bytes: Uint8Array; mime: "image/jpeg" | "image/png" }>) {
  return {
    get: async (ref: string) => entries[ref] ?? null,
  };
}

describe("herbarium model port", () => {
  it("parseRole accepts extractor@on_device", () => {
    expect(parseRole("extractor@on_device")).toEqual({ role: "extractor", lane: "on_device" });
  });

  it("parseRole refuses a role without a lane", () => {
    expect(parseRole("extractor")).toBeNull();
    expect(parseRole("extractor@nowhere")).toBeNull();
  });

  it("the probe role reports the on-device availability", async () => {
    const { sdk } = scripted("downloadable", ANSWER);
    const port = createAiPort({
      client: testClient(sdk),
      sdk,
      photos: photosOf({}),
      online: () => true,
      paused: () => false,
      maxImages: 6,
      now: () => "2026-11-24T09:00:00.000Z",
    });
    const answer = await port.call({ role: "probe@on_device", instructions: "", untrusted: [] });
    expect(answer).toMatchObject({ status: "ok", value: { text: "downloadable", model: "probe", provider: "on_device" } });
  });

  it("the probe role reports cloud reachability", async () => {
    const { sdk } = scripted("available", ANSWER);
    const at = (online: boolean, paused: boolean) =>
      createAiPort({
        client: testClient(sdk),
        sdk,
        photos: photosOf({}),
        online: () => online,
        paused: () => paused,
        maxImages: 6,
        now: () => "2026-11-24T09:00:00.000Z",
      });
    const reachable = await at(true, false).call({ role: "probe@in_cloud", instructions: "", untrusted: [] });
    expect(reachable).toMatchObject({ status: "ok", value: { text: "reachable", provider: "in_cloud" } });
    const offline = await at(false, false).call({ role: "probe@in_cloud", instructions: "", untrusted: [] });
    expect(offline).toMatchObject({ status: "ok", value: { text: "unreachable" } });
    const paused = await at(true, true).call({ role: "probe@in_cloud", instructions: "", untrusted: [] });
    expect(paused).toMatchObject({ status: "ok", value: { text: "unreachable" } });
  });

  it("an on-device role calls the SDK with ONLY_ON_DEVICE and the answer carries the lane", async () => {
    const { sdk, calls } = scripted("available", ANSWER);
    const port = createAiPort({
      client: testClient(sdk),
      sdk,
      photos: photosOf({}),
      online: () => true,
      paused: () => false,
      maxImages: 6,
      now: () => "2026-11-24T09:00:00.000Z",
    });
    const answer = await port.call({
      role: "extractor@on_device",
      instructions: "identify this plant",
      untrusted: [],
      maxOutputTokens: 100,
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.mode).toBe("ONLY_ON_DEVICE");
    expect(answer).toEqual({
      status: "ok",
      value: {
        text: "sage",
        tokensIn: 10,
        tokensOut: 20,
        costMicros: 0,
        model: "on-device",
        provider: "on_device",
        cacheStatus: "bypass",
      },
    });
  });

  it("a cloud role calls the SDK with ONLY_IN_CLOUD", async () => {
    const cloud: ModelAnswer = { text: "sage (cloud)", inferenceSource: "IN_CLOUD", inputTokens: 10, outputTokens: 20 };
    const { sdk, calls } = scripted("unavailable", cloud);
    const port = createAiPort({
      client: testClient(sdk),
      sdk,
      photos: photosOf({}),
      online: () => true,
      paused: () => false,
      maxImages: 6,
      now: () => "2026-11-24T09:00:00.000Z",
    });
    const answer = await port.call({ role: "summarizer@in_cloud", instructions: "summarize", untrusted: [] });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.mode).toBe("ONLY_IN_CLOUD");
    expect(answer).toMatchObject({
      status: "ok",
      value: { text: "sage (cloud)", costMicros: 50, model: "gemini-test", provider: "in_cloud" },
    });
  });

  it("the photo: lines become images and are removed from the prompt", async () => {
    const { sdk, calls } = scripted("available", ANSWER);
    const port = createAiPort({
      client: testClient(sdk),
      sdk,
      photos: photosOf({
        a: { bytes: new Uint8Array([1, 2]), mime: "image/jpeg" },
        b: { bytes: new Uint8Array([3]), mime: "image/png" },
      }),
      online: () => true,
      paused: () => false,
      maxImages: 6,
      now: () => "2026-11-24T09:00:00.000Z",
    });
    await port.call({ role: "extractor@on_device", instructions: "identify this\nphoto:a\nphoto:b\ndone", untrusted: [] });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.request.prompt).toBe("identify this\ndone");
    expect(calls[0]?.request.images).toEqual([
      { mimeType: "image/jpeg", base64: "AQI=" },
      { mimeType: "image/png", base64: "Aw==" },
    ]);
  });

  it("a missing photograph is refused and references over the limit are cut", async () => {
    const { sdk, calls } = scripted("available", ANSWER);
    const port = createAiPort({
      client: testClient(sdk),
      sdk,
      photos: photosOf({ a: { bytes: new Uint8Array([1]), mime: "image/jpeg" } }),
      online: () => true,
      paused: () => false,
      maxImages: 1,
      now: () => "2026-11-24T09:00:00.000Z",
    });
    const missing = await port.call({ role: "extractor@on_device", instructions: "photo:zz", untrusted: [] });
    expect(missing.status).toBe("error");
    if (missing.status !== "error") return;
    expect(missing.error.code).toBe("ai.photo_missing");
    expect(missing.error.class).toBe("not_found");
    await port.call({ role: "extractor@on_device", instructions: "identify\nphoto:a\nphoto:b", untrusted: [] });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.request.images).toHaveLength(1);
    expect(calls[0]?.request.prompt).toBe("identify");
  });

  it("tool is refused", async () => {
    const { sdk } = scripted("available", ANSWER);
    const port = createAiPort({
      client: testClient(sdk),
      sdk,
      photos: photosOf({}),
      online: () => true,
      paused: () => false,
      maxImages: 6,
      now: () => "2026-11-24T09:00:00.000Z",
    });
    const refused = await port.tool({ tool: "web_search", input: {} });
    expect(refused.status).toBe("error");
    if (refused.status !== "error") return;
    expect(refused.error.code).toBe("ai.no_tools");
    expect(refused.error.class).toBe("validation");
  });
});
