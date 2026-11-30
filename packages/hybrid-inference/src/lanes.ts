import { err, makeError, ok } from "@fp/kernel";
import type { Result } from "@fp/kernel";

export type LaneMode = "PREFER_ON_DEVICE" | "ONLY_ON_DEVICE" | "PREFER_IN_CLOUD" | "ONLY_IN_CLOUD";
export type Lane = "on_device" | "cloud";
export type DeviceAvailability = "available" | "downloading" | "downloadable" | "unavailable";

export interface ModelImage {
  mimeType: "image/jpeg" | "image/png";
  base64: string;
}

export interface ModelRequest {
  prompt: string;
  images: ModelImage[];
  responseSchemaJson: string | null;
  maxOutputTokens: number;
}

export interface ModelAnswer {
  text: string;
  inferenceSource: "ON_DEVICE" | "IN_CLOUD";
  inputTokens: number | null;
  outputTokens: number | null;
}

export interface StreamPiece {
  delta: string;
  final: ModelAnswer | null;
}

export interface HybridSdk {
  availability(): Promise<DeviceAvailability>;
  generate(mode: LaneMode, cloudModel: string, request: ModelRequest): Promise<ModelAnswer>;
  stream(mode: LaneMode, cloudModel: string, request: ModelRequest): AsyncIterable<StreamPiece>;
}

export interface CallContext {
  purpose: string;
  forbidCloud: boolean;
}

export interface LaneState {
  mode: LaneMode;
  lastLane: Lane | null;
}

export interface LaneStore {
  get(): LaneState;
  setMode(mode: LaneMode): void;
  recordLane(lane: Lane): void;
  subscribe(listener: (state: LaneState) => void): () => void;
}

export function effectiveMode(mode: LaneMode, forbidCloud: boolean): LaneMode {
  if (forbidCloud) {
    return "ONLY_ON_DEVICE";
  }
  return mode;
}

export function laneOf(source: ModelAnswer["inferenceSource"]): Lane {
  return source === "ON_DEVICE" ? "on_device" : "cloud";
}

function badRequest(operatorDetail: string): Result<null> {
  return err(
    makeError({
      class: "validation",
      code: "lane.bad_request",
      userMessage: "The request could not be sent.",
      operatorDetail,
      retryable: false,
    }),
  );
}

export function checkRequest(request: ModelRequest, context: CallContext): Result<null> {
  if (request.prompt.length < 1 || request.prompt.length > 60000) {
    return badRequest("prompt length");
  }
  if (!Number.isInteger(request.maxOutputTokens) || request.maxOutputTokens < 1 || request.maxOutputTokens > 4096) {
    return badRequest("maxOutputTokens");
  }
  if (request.images.length > 6) {
    return badRequest("image count");
  }
  if (context.purpose.length < 1 || context.purpose.length > 60) {
    return badRequest("purpose length");
  }
  return ok(null);
}

export function createLaneStore(initial: LaneMode): LaneStore {
  let state: LaneState = { mode: initial, lastLane: null };
  const listeners = new Set<(state: LaneState) => void>();

  function notify(): void {
    const snapshot: LaneState = { ...state };
    for (const listener of listeners) {
      listener({ ...snapshot });
    }
  }

  return {
    get(): LaneState {
      return { ...state };
    },
    setMode(mode: LaneMode): void {
      if (mode === state.mode) {
        return;
      }
      state = { ...state, mode };
      notify();
    },
    recordLane(lane: Lane): void {
      if (lane === state.lastLane) {
        return;
      }
      state = { ...state, lastLane: lane };
      notify();
    },
    subscribe(listener: (state: LaneState) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
