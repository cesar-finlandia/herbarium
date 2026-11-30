// packages/android-bridge/src/hybrid-inference.ts - the web side of the hybrid-inference capability of @fp/android-shell (subpath @fp/android-bridge/hybrid).
//
// The app answers a model call through Firebase AI Logic with an on-device first lane and reports which lane answered; in a browser there is no plugin,
// so hybridInference() is null and the caller uses @fp/hybrid-inference directly. The plugin never rejects; a failure is an `error` word the bridge maps.
import { getPlugin, listen } from "./host.js";
import type { HostGlobal } from "./host.js";

export type HybridMode = "PREFER_ON_DEVICE" | "ONLY_ON_DEVICE" | "PREFER_IN_CLOUD" | "ONLY_IN_CLOUD";
export type HybridStatus = "available" | "downloadable" | "downloading" | "unavailable";
export interface HybridImage { mimeType: "image/jpeg" | "image/png"; base64: string }
export interface HybridRequest { mode: HybridMode; cloudModel: string; prompt: string; image: HybridImage | null; maxOutputTokens: number }
export interface HybridAnswer { text: string; inferenceSource: "ON_DEVICE" | "IN_CLOUD"; inputTokens: number | null; outputTokens: number | null }
export type HybridFailure = "busy" | "quota" | "unavailable" | "bad_request" | "failed";
export type HybridResult = { ok: true; answer: HybridAnswer } | { ok: false; code: HybridFailure };
export interface HybridInference {
  status(): Promise<HybridStatus>;
  download(onProgress: (bytes: number) => void): Promise<boolean>;
  generate(request: HybridRequest): Promise<HybridResult>;
}

const STATUSES = ["available", "downloadable", "downloading", "unavailable"];
const SOURCES = ["ON_DEVICE", "IN_CLOUD"];
const FAILURES = ["busy", "quota", "unavailable", "bad_request", "failed"];

const count = (value: unknown): number | null => (typeof value === "number" ? value : null);

/** The capability of the app (plugin ShellHybridInference), or null in a browser or when the app does not have it. */
export function hybridInference(g?: HostGlobal): HybridInference | null {
  const plugin = getPlugin("ShellHybridInference", g);
  if (plugin === null) return null;
  return {
    status: async (): Promise<HybridStatus> => {
      try {
        const word = (await (plugin.status as () => Promise<unknown>).call(plugin) as { status?: unknown } | null)?.status;
        return (typeof word === "string" && STATUSES.includes(word) ? word : "unavailable") as HybridStatus;
      } catch {
        return "unavailable";
      }
    },
    download: async (onProgress: (bytes: number) => void): Promise<boolean> => {
      const stop = listen(plugin, "hybridDownload", (data) => {
        if (typeof data?.bytes === "number") onProgress(data.bytes);
      });
      try {
        const answer = await (plugin.download as () => Promise<unknown>).call(plugin);
        return (answer as { completed?: unknown } | null)?.completed === true;
      } catch {
        return false;
      } finally {
        stop();
      }
    },
    generate: async (request: HybridRequest): Promise<HybridResult> => {
      if (request.prompt === "" || request.cloudModel === "" || !Number.isInteger(request.maxOutputTokens) || request.maxOutputTokens < 1 || request.maxOutputTokens > 4096 || (request.image !== null && request.image.base64 === "")) {
        return { ok: false, code: "bad_request" };
      }
      try {
        const answer = await (plugin.generate as (options: HybridRequest) => Promise<unknown>).call(plugin, request) as Record<string, unknown> | null;
        if (typeof answer?.text === "string" && typeof answer?.inferenceSource === "string" && SOURCES.includes(answer.inferenceSource)) {
          return { ok: true, answer: { text: answer.text, inferenceSource: answer.inferenceSource as HybridAnswer["inferenceSource"], inputTokens: count(answer.inputTokens), outputTokens: count(answer.outputTokens) } };
        }
        if (typeof answer?.error === "string" && FAILURES.includes(answer.error)) return { ok: false, code: answer.error as HybridFailure };
        return { ok: false, code: "failed" };
      } catch {
        return { ok: false, code: "failed" };
      }
    },
  };
}
