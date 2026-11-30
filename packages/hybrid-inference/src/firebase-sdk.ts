import type { FirebaseApp } from "firebase/app";
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode } from "firebase/ai";
import type {
  EnhancedGenerateContentResponse,
  LanguageModelExpected,
  Part,
} from "firebase/ai";
import {
  CustomProvider,
  getLimitedUseToken,
  getToken as getAppCheckToken,
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
} from "firebase/app-check";
import type { AppCheckPort } from "./app-check.js";
import type { HybridSdk } from "./lanes.js";
import type { DeviceAvailability, LaneMode, ModelAnswer, ModelRequest } from "./lanes.js";

// A Prompt API whose availability never settles (a component check stuck in
// some browser builds) must not hang the caller: past the limit the model
// counts as unavailable, and the page names the missing lane instead of
// hanging on "Checking" (E2E-43 F-43-06). Rejections propagate, so callers
// keep their thrown-vs-unavailable distinction.
export const AVAILABILITY_TIMEOUT_MS = 10_000;

export async function availabilityWithTimeout(
  call: () => Promise<string>,
  timeoutMs: number = AVAILABILITY_TIMEOUT_MS,
): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      call(),
      new Promise<string>((resolve) => {
        timer = setTimeout(() => resolve("unavailable"), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export interface FirebaseSdkOptions {
  app: FirebaseApp;
  useLimitedUseAppCheckTokens: boolean;
  languages: string[];
}

const MODES: Record<LaneMode, InferenceMode> = {
  PREFER_ON_DEVICE: InferenceMode.PREFER_ON_DEVICE,
  ONLY_ON_DEVICE: InferenceMode.ONLY_ON_DEVICE,
  PREFER_IN_CLOUD: InferenceMode.PREFER_IN_CLOUD,
  ONLY_IN_CLOUD: InferenceMode.ONLY_IN_CLOUD,
};

const SCHEMA_SENTENCE = "Answer with one JSON object that matches this JSON Schema and nothing else:";

function partsFor(request: ModelRequest): Array<string | Part> {
  let text = request.prompt;
  if (request.responseSchemaJson !== null) {
    text += `\n\n${SCHEMA_SENTENCE}\n${request.responseSchemaJson}`;
  }
  const parts: Array<string | Part> = [{ text }];
  for (const image of request.images) {
    parts.push({ inlineData: { mimeType: image.mimeType, data: image.base64 } });
  }
  return parts;
}

function answerOf(response: EnhancedGenerateContentResponse): ModelAnswer {
  // the SDK's InferenceSource values are lower case ("on_device", "in_cloud", firebase/ai 2.x); this package's are upper case
  const raw: unknown = response.inferenceSource;
  const source = typeof raw === "string" ? raw.toUpperCase() : "";
  if (source !== "ON_DEVICE" && source !== "IN_CLOUD") {
    throw new Error("lane.unknown_source");
  }
  const usage = response.usageMetadata;
  return {
    text: response.text(),
    inferenceSource: source,
    inputTokens: typeof usage?.promptTokenCount === "number" ? usage.promptTokenCount : null,
    outputTokens:
      typeof usage?.candidatesTokenCount === "number" ? usage.candidatesTokenCount : null,
  };
}

export function createFirebaseSdk(options: FirebaseSdkOptions): HybridSdk {
  const ai = getAI(options.app, {
    backend: new GoogleAIBackend(),
    useLimitedUseAppCheckTokens: options.useLimitedUseAppCheckTokens,
  });

  function deviceInputs(request: ModelRequest): LanguageModelExpected[] {
    const expectedInputs: LanguageModelExpected[] = [{ type: "text", languages: options.languages }];
    if (request.images.length > 0) expectedInputs.push({ type: "image" });
    return expectedInputs;
  }

  // The SDK sends the request to the cloud even under ONLY_ON_DEVICE when the browser has no usable model, and says so only
  // in the answer, after the photographs have left the device. So under ONLY_ON_DEVICE nothing is sent unless the browser's
  // own model answers "available" for exactly these inputs (CORE-28: a sensitive specimen never leaves the device).
  async function requireDevice(mode: LaneMode, request: ModelRequest): Promise<void> {
    if (mode !== "ONLY_ON_DEVICE") return;
    const model = (globalThis as { LanguageModel?: { availability: (options: object) => Promise<string> } }).LanguageModel;
    let state = "unavailable";
    if (model !== undefined) {
      try {
        state = await availabilityWithTimeout(() =>
          model.availability({
            expectedInputs: deviceInputs(request),
            expectedOutputs: [{ type: "text", languages: options.languages }],
          }),
        );
      } catch {
        state = "unavailable";
      }
    }
    if (state !== "available") throw new Error(`lane.on_device_unavailable: the browser model is ${state}; nothing was sent`);
  }

  function modelFor(mode: LaneMode, cloudModel: string, request: ModelRequest) {
    const expectedInputs = deviceInputs(request);
    return getGenerativeModel(ai, {
      mode: MODES[mode],
      inCloudParams: {
        model: cloudModel,
        generationConfig: { maxOutputTokens: request.maxOutputTokens },
      },
      onDeviceParams: {
        createOptions: {
          expectedInputs,
          expectedOutputs: [{ type: "text", languages: options.languages }],
        },
      },
    });
  }

  return {
    async availability(): Promise<DeviceAvailability> {
      const scope = globalThis as {
        LanguageModel?: { availability: () => Promise<string> };
      };
      const model = scope.LanguageModel;
      if (model === undefined) {
        return "unavailable";
      }
      const availability = await availabilityWithTimeout(() => model.availability());
      if (
        availability === "available" ||
        availability === "downloading" ||
        availability === "downloadable"
      ) {
        return availability;
      }
      return "unavailable";
    },

    async generate(mode: LaneMode, cloudModel: string, request: ModelRequest): Promise<ModelAnswer> {
      await requireDevice(mode, request);
      const model = modelFor(mode, cloudModel, request);
      const result = await model.generateContent(partsFor(request));
      return answerOf(result.response);
    },

    async *stream(mode: LaneMode, cloudModel: string, request: ModelRequest) {
      await requireDevice(mode, request);
      const model = modelFor(mode, cloudModel, request);
      const result = await model.generateContentStream(partsFor(request));
      for await (const chunk of result.stream) {
        yield { delta: chunk.text(), final: null };
      }
      yield { delta: "", final: answerOf(await result.response) };
    },
  };
}

export function createAppCheckPort(
  app: FirebaseApp,
  options: { siteKey: string; debug: boolean; hostname: string; debugToken?: string },
): AppCheckPort {
  if (
    options.debug &&
    options.hostname !== "localhost" &&
    options.hostname !== "127.0.0.1"
  ) {
    throw new Error("appcheck.debug_refused");
  }
  if (options.debug) {
    // a fixed token (registered in the Firebase console) lets a fresh browser profile pass App Check on localhost;
    // without one the SDK makes a new token per profile and prints it for registration
    (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN: boolean | string }).FIREBASE_APPCHECK_DEBUG_TOKEN =
      options.debugToken ?? true;
  }
  // In debug (localhost only) the SDK exchanges the debug token before the
  // provider is ever asked, so the provider is a custom one that only stores
  // the app: constructing the enterprise provider here would load its
  // reCAPTCHA frame although no token is ever requested from it (E2E-43 F-43-32).
  // A call that reaches the custom provider rejects loudly instead of attesting.
  const appCheck = initializeAppCheck(app, {
    provider: options.debug
      ? new CustomProvider({ getToken: () => Promise.reject(new Error("appcheck.debug_provider_called")) })
      : new ReCaptchaEnterpriseProvider(options.siteKey),
    isTokenAutoRefreshEnabled: true,
  });
  return {
    async getToken(limitedUse: boolean): Promise<string | null> {
      try {
        if (limitedUse) {
          return (await getLimitedUseToken(appCheck)).token;
        }
        return (await getAppCheckToken(appCheck, false)).token;
      } catch {
        return null;
      }
    },
  };
}
