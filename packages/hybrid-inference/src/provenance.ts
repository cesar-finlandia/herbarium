import { laneOf } from "./lanes.js";
import type { Lane, LaneMode, ModelAnswer } from "./lanes.js";

export interface CloudRate {
  inputMicrosPerMillion: number;
  outputMicrosPerMillion: number;
}

export interface CallRecord {
  id: string;
  purpose: string;
  modeRequested: LaneMode;
  modeApplied: LaneMode;
  lane: Lane;
  cloudModel: string | null;
  startedAt: string;
  durationMs: number;
  inputTokens: number | null;
  outputTokens: number | null;
  forcedLocal: boolean;
  costMicros: number | null;
}

export interface RecordInput {
  id: string;
  purpose: string;
  modeRequested: LaneMode;
  modeApplied: LaneMode;
  answer: ModelAnswer;
  cloudModel: string;
  startedAt: string;
  durationMs: number;
  forbidCloud: boolean;
  rate: CloudRate;
}

export function buildCallRecord(input: RecordInput): CallRecord {
  const lane = laneOf(input.answer.inferenceSource);
  const forcedLocal = input.modeRequested !== input.modeApplied;
  const cloudModel = lane === "cloud" ? input.cloudModel : null;
  let costMicros: number | null;
  if (lane === "on_device") {
    costMicros = 0;
  } else if (input.answer.inputTokens === null || input.answer.outputTokens === null) {
    costMicros = null;
  } else {
    costMicros = Math.round(
      (input.answer.inputTokens * input.rate.inputMicrosPerMillion) / 1000000 +
        (input.answer.outputTokens * input.rate.outputMicrosPerMillion) / 1000000,
    );
  }
  return {
    id: input.id,
    purpose: input.purpose,
    modeRequested: input.modeRequested,
    modeApplied: input.modeApplied,
    lane,
    cloudModel,
    startedAt: input.startedAt,
    durationMs: input.durationMs,
    inputTokens: input.answer.inputTokens,
    outputTokens: input.answer.outputTokens,
    forcedLocal,
    costMicros,
  };
}
