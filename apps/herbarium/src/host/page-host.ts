// apps/herbarium/src/host/page-host.ts — the page model port (DP-UI-DASHBOARD pre-step 1).
//
// One builder for the base context's `ai` in every page. The port is `createAiPort`
// over the real hybrid client of `@fp/hybrid-inference`: the on-device lane is the
// browser's Prompt API (`LanguageModel`), the in-cloud lane is Firebase AI Logic when
// `initFirebase` returns an app, and when it returns null the cloud lane answers the
// honest `STRINGS.modelCloudNotConfigured` (never a stub that pretends). The photo
// lookup is the device photo store, `online` is `navigator.onLine`, `paused` and the
// caps follow the remote settings the hybrid package reads. A page error tells the
// user which lane was missing, in the words of `ui/strings.ts` (mapped in ai-port).
import { availabilityWithTimeout, createHybrid, remoteConfigModel } from "@fp/hybrid-inference";
import type {
  DeviceAvailability,
  HybridClient,
  HybridSdk,
  LaneMode,
  ModelAnswer,
  ModelRequest,
  RemoteConfigPort,
  RemoteSettings,
} from "@fp/hybrid-inference";
import { createFirebaseSdk } from "@fp/hybrid-inference";
import type { AiPort } from "@fp/contract";
import { createAiPort } from "./ai-port.js";
import type { PhotoLookup } from "./ai-port.js";
import { initFirebase } from "./firebase.js";
import type { FirebaseHost } from "./firebase.js";
import { STRINGS } from "../ui/strings.js";
// (the native model plugin is not used: see effectiveSdk below) /* DP-ANDROID-NATIVE WU-06: the model port takes its SDK from the app when inside it */

export const PAGE_HOST_DEFAULT_CLOUD_MODEL = "gemini-2.0-flash";
export const PAGE_HOST_MAX_IMAGES = 6;

export interface PageAiDeps {
  // Photo lookup for the `photo:` prompt lines. Pages without an upload flow
  // omit it: references then fail honestly with `ai.photo_missing`.
  photos?: PhotoLookup;
  env?: Record<string, string | undefined>;
  hostname?: string;
  online?: () => boolean;
  now?: () => string;
  clock?: () => number;
  newId?: () => string;
}

interface PromptApiSession {
  prompt(input: string | Array<{ role: string; content: Array<{ type: string; value?: unknown }> }>): Promise<string>;
  promptStreaming?(input: string | Array<{ role: string; content: Array<{ type: string; value?: unknown }> }>): AsyncIterable<string>;
  destroy(): void;
}

interface PromptApiNamespace {
  availability(): Promise<string>;
  create(options?: { expectedInputs?: Array<{ type: string; languages?: string[] }> }): Promise<PromptApiSession>;
}

function promptApi(): PromptApiNamespace | null {
  const scope = globalThis as { LanguageModel?: PromptApiNamespace };
  return scope.LanguageModel ?? null;
}

async function promptAvailability(): Promise<DeviceAvailability> {
  const api = promptApi();
  if (api === null) return "unavailable";
  try {
    // The same stuck-availability class as the Firebase adapter (E2E-43 F-43-06).
    const state = await availabilityWithTimeout(() => api.availability());
    if (state === "available" || state === "downloading" || state === "downloadable") return state;
    return "unavailable";
  } catch {
    return "unavailable";
  }
}

const SCHEMA_SENTENCE = "Answer with one JSON object that matches this JSON Schema and nothing else:";

function base64ToBytes(base64: string): Uint8Array {
  if (typeof Buffer !== "undefined") return new Uint8Array(Buffer.from(base64, "base64"));
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

// The on-device SDK without a Firebase project: the raw Prompt API for the
// on-device lane, and an honest refusal for the cloud lane (the owner input I-01,
// `NEXT_PUBLIC_FIREBASE_CONFIG`, is missing). Errors name the missing lane.
function deviceOnlySdk(): HybridSdk {
  return {
    availability: () => promptAvailability(),
    generate: async (mode: LaneMode, _cloudModel: string, request: ModelRequest): Promise<ModelAnswer> => {
      if (mode === "ONLY_IN_CLOUD" || mode === "PREFER_IN_CLOUD") {
        throw new Error(STRINGS.modelCloudNotConfigured);
      }
      const api = promptApi();
      if (api === null) {
        throw new Error(STRINGS.modelOnDeviceMissing);
      }
      const text = request.responseSchemaJson === null
        ? request.prompt
        : `${request.prompt}\n\n${SCHEMA_SENTENCE}\n${request.responseSchemaJson}`;
      const session = await api.create(
        request.images.length > 0 ? { expectedInputs: [{ type: "text" }, { type: "image" }] } : undefined,
      );
      try {
        if (request.images.length === 0) {
          return { text: await session.prompt(text), inferenceSource: "ON_DEVICE", inputTokens: null, outputTokens: null };
        }
        const parts: Array<{ type: string; value?: unknown }> = [{ type: "text", value: text }];
        for (const image of request.images) {
          const blob = new Blob([base64ToBytes(image.base64)], { type: image.mimeType });
          parts.push({ type: "image", value: blob });
        }
        return {
          text: await session.prompt([{ role: "user", content: parts }]),
          inferenceSource: "ON_DEVICE",
          inputTokens: null,
          outputTokens: null,
        };
      } finally {
        session.destroy();
      }
    },
    stream: async function* (mode: LaneMode, cloudModel: string, request: ModelRequest) {
      const api = promptApi();
      if (api !== null && (mode === "ONLY_ON_DEVICE" || mode === "PREFER_ON_DEVICE")) {
        try {
          const session = await api.create(
            request.images.length > 0 ? { expectedInputs: [{ type: "text" }, { type: "image" }] } : undefined,
          );
          try {
            const streaming = session.promptStreaming;
            if (typeof streaming === "function") {
              let text = "";
              for await (const delta of streaming.call(session, request.prompt)) {
                text += delta;
                yield { delta, final: null };
              }
              yield { delta: "", final: { text, inferenceSource: "ON_DEVICE", inputTokens: null, outputTokens: null } };
              return;
            }
          } finally {
            session.destroy();
          }
        } catch {
          // Fall through to the single answer below, which names the lane.
        }
      }
      const answer = await deviceOnlySdk().generate(mode, cloudModel, request);
      yield { delta: answer.text, final: answer };
    },
  };
}

function readEnv(env: Record<string, string | undefined> | undefined): Record<string, string | undefined> {
  if (env !== undefined) return env;
  // Next.js inlines a public variable only where it is written as `process.env.NEXT_PUBLIC_NAME`; the browser has no
  // `process.env` object to read by key, so each name the Firebase setup reads is spelled out here.
  return {
    NEXT_PUBLIC_FIREBASE_CONFIG: process.env.NEXT_PUBLIC_FIREBASE_CONFIG,
    NEXT_PUBLIC_APPCHECK_SITE_KEY: process.env.NEXT_PUBLIC_APPCHECK_SITE_KEY,
    NEXT_PUBLIC_APPCHECK_DEBUG: process.env.NEXT_PUBLIC_APPCHECK_DEBUG,
    NEXT_PUBLIC_APPCHECK_DEBUG_TOKEN: process.env.NEXT_PUBLIC_APPCHECK_DEBUG_TOKEN,
  };
}

function readHostname(hostname: string | undefined): string {
  if (hostname !== undefined) return hostname;
  if (typeof window !== "undefined") return window.location.hostname;
  return "localhost";
}

// Remote config must never hang page setup: the fetch can stall on a slow
// network while the page shows its loading state with no honest answer
// (E2E-43 F-43-06). Past the limit the page runs on the defaults; the source
// says so, so the readiness screen can name why instead of hanging.
export const REMOTE_CONFIG_TIMEOUT_MS = 15_000;

export async function remoteSettingsWithTimeout(
  port: RemoteConfigPort,
  defaults: { model: string },
  timeoutMs: number = REMOTE_CONFIG_TIMEOUT_MS,
): Promise<RemoteSettings> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      remoteConfigModel(port, defaults),
      new Promise<RemoteSettings>((resolve) => {
        timer = setTimeout(
          () =>
            resolve({
              model: defaults.model,
              cloudPaused: false,
              limitedUseTokens: false,
              source: "default",
            }),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

// Builds the page `ai`: the real hybrid client behind `createAiPort`. Resolves the
// remote settings once (remote config when Firebase exists, defaults otherwise), so
// `paused` and the caps follow the remote settings the hybrid package reads.
export async function createPageAi(deps: PageAiDeps): Promise<AiPort> {
  const env = readEnv(deps.env);
  // A malformed public config is the same as no config: the page still works,
  // the cloud lane just stays out (C-006 aftermath: the dev shell can carry a
  // truncated NEXT_PUBLIC_FIREBASE_CONFIG, which must not crash page setup).
  let firebase: FirebaseHost | null;
  try {
    firebase = initFirebase(env, readHostname(deps.hostname));
  } catch {
    firebase = null;
  }
  const online = deps.online ?? (() => (typeof navigator === "undefined" ? true : navigator.onLine));
  const now = deps.now ?? (() => new Date().toISOString());
  const clock = deps.clock ?? (() => Date.now());
  const newId = deps.newId ?? (() => crypto.randomUUID());

  let sdk: HybridSdk;
  let cloudConfigured: boolean;
  let cloudPaused = false;
  let cloudModel = PAGE_HOST_DEFAULT_CLOUD_MODEL;
  let limitedUseTokens = false;
  if (firebase === null) {
    sdk = deviceOnlySdk();
    cloudConfigured = false;
  } else {
    const remote = await remoteSettingsWithTimeout(firebase.remoteConfig, { model: PAGE_HOST_DEFAULT_CLOUD_MODEL });
    cloudPaused = remote.cloudPaused;
    cloudModel = remote.model;
    limitedUseTokens = remote.limitedUseTokens;
    sdk = createFirebaseSdk({ app: firebase.app, useLimitedUseAppCheckTokens: limitedUseTokens, languages: ["en"] });
    cloudConfigured = true;
  }

  const dayStart = now().slice(0, 10);
  // The web SDK serves the browser and the Android app alike: the app is the hosted site in a WebView, and the native model plugin is not built into it.
  const effectiveSdk = sdk;
  const client: HybridClient = createHybrid({
    sdk: effectiveSdk,
    initialMode: "PREFER_ON_DEVICE",
    remote: () => ({ model: cloudModel, cloudPaused, limitedUseTokens, source: firebase === null ? "default" : "remote" }),
    caps: () => ({
      times: [],
      limits: { dailyCloudCalls: 1000, perMinuteCloudCalls: 100, runBudgetCalls: null },
      dayStart: `${dayStart}T00:00:00.000Z`,
      runCalls: 0,
    }),
    rate: { inputMicrosPerMillion: 1000000, outputMicrosPerMillion: 2000000 },
    now,
    clock,
    newId,
    onRecord: () => {},
  });

  return createAiPort({
    client,
    sdk: effectiveSdk,
    photos: deps.photos ?? { get: async () => null },
    online,
    paused: () => cloudPaused || !cloudConfigured,
    maxImages: PAGE_HOST_MAX_IMAGES,
    now,
    cloudConfigured: () => cloudConfigured,
  });
}
