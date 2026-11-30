import { err, makeError, ok } from "@fp/kernel";
import type { Result } from "@fp/kernel";

export interface CapLimits {
  dailyCloudCalls: number;
  perMinuteCloudCalls: number;
  runBudgetCalls: number | null;
}

export interface CapState {
  remainingToday: number;
  remainingThisMinute: number;
  remainingInRun: number | null;
}

export function capCheck(
  cloudCallTimes: string[],
  limits: CapLimits,
  now: string,
  dayStart: string,
  runCalls: number,
): Result<CapState> {
  if (limits.runBudgetCalls !== null && runCalls >= limits.runBudgetCalls) {
    return err(
      makeError({
        class: "budget_exhausted",
        code: "caps.run_budget",
        userMessage: "This run reached its call budget.",
        operatorDetail: "runBudgetCalls reached",
        retryable: false,
      }),
    );
  }
  const nowMs = Date.parse(now);
  const dayStartMs = Date.parse(dayStart);
  let usedToday = 0;
  let usedMinute = 0;
  for (const time of cloudCallTimes) {
    const timeMs = Date.parse(time);
    if (Number.isNaN(timeMs)) {
      continue;
    }
    if (dayStartMs <= timeMs && timeMs <= nowMs) {
      usedToday += 1;
    }
    if (nowMs - 60000 < timeMs && timeMs <= nowMs) {
      usedMinute += 1;
    }
  }
  if (usedToday >= limits.dailyCloudCalls) {
    return err(
      makeError({
        class: "budget_exhausted",
        code: "caps.daily_reached",
        userMessage: "The daily cloud limit is reached.",
        operatorDetail: "dailyCloudCalls reached",
        retryable: false,
      }),
    );
  }
  if (usedMinute >= limits.perMinuteCloudCalls) {
    return err(
      makeError({
        class: "rate_limited",
        code: "caps.rate_limited",
        userMessage: "Too many cloud calls this minute. Try again in a moment.",
        operatorDetail: "perMinuteCloudCalls reached",
        retryable: true,
      }),
    );
  }
  return ok({
    remainingToday: limits.dailyCloudCalls - usedToday,
    remainingThisMinute: limits.perMinuteCloudCalls - usedMinute,
    remainingInRun: limits.runBudgetCalls === null ? null : limits.runBudgetCalls - runCalls,
  });
}
