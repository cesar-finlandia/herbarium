import { err, makeError } from "@fp/kernel";
import type { PlatformError, Result } from "@fp/kernel";
import { buildCallRecord } from "./provenance.js";
import type { CallRecord, CloudRate } from "./provenance.js";
import { capCheck } from "./caps.js";
import type { CapLimits } from "./caps.js";
import { checkRequest, createLaneStore, effectiveMode, laneOf } from "./lanes.js";
import type {
  CallContext,
  HybridSdk,
  LaneMode,
  LaneState,
  ModelAnswer,
  ModelRequest,
  StreamPiece,
} from "./lanes.js";
import type { RemoteSettings } from "./remote-config.js";

export interface CapSource {
  times: string[];
  limits: CapLimits;
  dayStart: string;
  runCalls: number;
}

export interface HybridOptions {
  sdk: HybridSdk;
  initialMode: LaneMode;
  remote: () => RemoteSettings;
  caps: () => CapSource;
  rate: CloudRate;
  now: () => string;
  clock: () => number;
  newId: () => string;
  onRecord: (record: CallRecord) => void;
}

export interface CallOutcome {
  text: string;
  record: CallRecord;
}

export interface HybridClient {
  call(request: ModelRequest, context: CallContext): Promise<Result<CallOutcome>>;
  stream(request: ModelRequest, context: CallContext): Promise<Result<AsyncIterable<StreamPiece>>>;
  setMode(mode: LaneMode): void;
  onLaneChange(listener: (state: LaneState) => void): () => void;
  state(): LaneState;
}

interface Plan {
  requested: LaneMode;
  applied: LaneMode;
  cloudModel: string;
}

export function createHybrid(options: HybridOptions): HybridClient {
  const store = createLaneStore(options.initialMode);

  type PlanResult = { status: "ok"; value: Plan } | { status: "error"; error: PlatformError };

  function planFailure(error: PlatformError): PlanResult {
    return { status: "error", error };
  }

  function plan(request: ModelRequest, context: CallContext): PlanResult {
    const checked = checkRequest(request, context);
    if (checked.status === "error") {
      return planFailure(checked.error);
    }
    const requested = store.get().mode;
    let applied = effectiveMode(requested, context.forbidCloud);
    const remote = options.remote();
    if (applied === "ONLY_ON_DEVICE") {
      return { status: "ok", value: { requested, applied, cloudModel: remote.model } };
    }
    const caps = options.caps();
    const capResult = capCheck(caps.times, caps.limits, options.now(), caps.dayStart, caps.runCalls);
    const capError = capResult.status === "error" ? capResult : null;
    const cloudClosed = remote.cloudPaused || capError !== null;
    if (cloudClosed && applied === "ONLY_IN_CLOUD") {
      if (remote.cloudPaused) {
        return planFailure(
          makeError({
            class: "degraded",
            code: "lane.paused",
            userMessage: "The cloud is paused by the operator.",
            operatorDetail: "cloud_paused is true",
            retryable: false,
          }),
        );
      }
      if (capError !== null) {
        return planFailure(capError.error);
      }
    }
    if (cloudClosed) {
      applied = "ONLY_ON_DEVICE";
    }
    return { status: "ok", value: { requested, applied, cloudModel: remote.model } };
  }

  function recordCall(
    planned: Plan,
    context: CallContext,
    answer: ModelAnswer,
    startedAt: string,
    durationMs: number,
  ): CallRecord {
    const record = buildCallRecord({
      id: options.newId(),
      purpose: context.purpose,
      modeRequested: planned.requested,
      modeApplied: planned.applied,
      answer,
      cloudModel: planned.cloudModel,
      startedAt,
      durationMs,
      forbidCloud: context.forbidCloud,
      rate: options.rate,
    });
    store.recordLane(laneOf(answer.inferenceSource));
    options.onRecord(record);
    return record;
  }

  function sdkFailure(applied: LaneMode, thrown: unknown): Result<never> {
    const operatorDetail = thrown instanceof Error ? thrown.message : String(thrown);
    if (applied === "ONLY_ON_DEVICE") {
      return err(
        makeError({
          class: "upstream_unavailable",
          code: "lane.on_device_unavailable",
          userMessage: "The on-device model could not answer.",
          operatorDetail,
          retryable: true,
        }),
      );
    }
    return err(
      makeError({
        class: "upstream_unavailable",
        code: "lane.sdk_failed",
        userMessage: "The model could not answer. Try again.",
        operatorDetail,
        retryable: true,
      }),
    );
  }

  async function* streamInto(
    planned: Plan,
    context: CallContext,
    request: ModelRequest,
    startedAt: string,
    t0: number,
  ): AsyncGenerator<StreamPiece> {
    try {
      for await (const piece of options.sdk.stream(planned.applied, planned.cloudModel, request)) {
        if (piece.final !== null) {
          if (planned.applied === "ONLY_ON_DEVICE" && piece.final.inferenceSource === "IN_CLOUD") {
            throw new Error("lane.contract_broken");
          }
          recordCall(planned, context, piece.final, startedAt, options.clock() - t0);
        }
        yield piece;
      }
    } catch (error) {
      if (error instanceof Error && error.message === "lane.contract_broken") {
        throw error;
      }
      throw new Error("lane.sdk_failed");
    }
  }

  return {
    async call(request: ModelRequest, context: CallContext): Promise<Result<CallOutcome>> {
      const plannedResult = plan(request, context);
      if (plannedResult.status !== "ok") {
        return plannedResult;
      }
      const planned = plannedResult.value;
      const t0 = options.clock();
      const startedAt = options.now();
      let answer: ModelAnswer;
      try {
        answer = await options.sdk.generate(planned.applied, planned.cloudModel, request);
      } catch (thrown) {
        return sdkFailure(planned.applied, thrown);
      }
      if (planned.applied === "ONLY_ON_DEVICE" && answer.inferenceSource === "IN_CLOUD") {
        return err(
          makeError({
            class: "internal",
            code: "lane.contract_broken",
            userMessage: "The answer was refused because it came from the wrong lane.",
            operatorDetail: "sdk answered IN_CLOUD under ONLY_ON_DEVICE",
            retryable: false,
          }),
        );
      }
      const record = recordCall(planned, context, answer, startedAt, options.clock() - t0);
      return { status: "ok", value: { text: answer.text, record } };
    },

    async stream(
      request: ModelRequest,
      context: CallContext,
    ): Promise<Result<AsyncIterable<StreamPiece>>> {
      const plannedResult = plan(request, context);
      if (plannedResult.status !== "ok") {
        return plannedResult;
      }
      const planned = plannedResult.value;
      const t0 = options.clock();
      const startedAt = options.now();
      return { status: "ok", value: streamInto(planned, context, request, startedAt, t0) };
    },

    setMode(mode: LaneMode): void {
      store.setMode(mode);
    },

    onLaneChange(listener: (state: LaneState) => void): () => void {
      return store.subscribe(listener);
    },

    state(): LaneState {
      return store.get();
    },
  };
}
