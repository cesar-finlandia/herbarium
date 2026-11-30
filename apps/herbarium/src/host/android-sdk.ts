// apps/herbarium/src/host/android-sdk.ts — the Android model adapter (DP-APP-HOST §5.3).
//
// Inside the app the hybrid calls go through the Android plugin instead of Firebase AI
// Logic. The plugin's words map one to one onto the hybrid SDK: `status()` onto
// `availability()`, `generate()` onto `generate()` with the single image the SDK accepts,
// and `stream()` yields the whole answer as one piece followed by the final piece.
//
// The plugin type mirrors `HybridInference` of `@fp/android-bridge/hybrid`
// (DP-ANDROID-HYBRID-01 §3). That file has not landed yet, so the shape is declared here;
// the import becomes that path, with no behavior change, as soon as it lands.
import type { DeviceAvailability, HybridSdk, LaneMode, ModelAnswer, ModelImage, ModelRequest } from "@fp/hybrid-inference";

export type AndroidHybridStatus = "available" | "downloadable" | "downloading" | "unavailable";

export interface AndroidHybridRequest {
  mode: LaneMode;
  cloudModel: string;
  prompt: string;
  image: ModelImage | null;
  maxOutputTokens: number;
}

export interface AndroidHybridAnswer {
  text: string;
  inferenceSource: "ON_DEVICE" | "IN_CLOUD";
  inputTokens: number | null;
  outputTokens: number | null;
}

export type AndroidHybridResult = { ok: true; answer: AndroidHybridAnswer } | { ok: false; code: string };

export interface AndroidHybridPlugin {
  status(): Promise<AndroidHybridStatus>;
  generate(request: AndroidHybridRequest): Promise<AndroidHybridResult>;
}

export function createAndroidSdk(plugin: AndroidHybridPlugin): HybridSdk {
  async function answerFor(mode: LaneMode, cloudModel: string, request: ModelRequest): Promise<ModelAnswer> {
    const prompt =
      request.responseSchemaJson === null ? request.prompt : `${request.prompt}\n\n${request.responseSchemaJson}`;
    const result = await plugin.generate({
      mode,
      cloudModel,
      prompt,
      image: request.images[0] ?? null,
      maxOutputTokens: request.maxOutputTokens,
    });
    if (!result.ok) throw new Error(`lane.${result.code}`);
    return result.answer;
  }

  async function availability(): Promise<DeviceAvailability> {
    return plugin.status();
  }

  return {
    availability,
    generate: (mode, cloudModel, request) => answerFor(mode, cloudModel, request),
    stream: async function* (mode, cloudModel, request) {
      const answer = await answerFor(mode, cloudModel, request);
      yield { delta: answer.text, final: null };
      yield { delta: "", final: answer };
    },
  };
}
