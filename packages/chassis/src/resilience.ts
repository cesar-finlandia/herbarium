// @fp/chassis resilience — thin adapter over chassis retry primitive
import type { Result } from "@fp/kernel";
import { ok, err, makeError } from "@fp/kernel";

export interface ResilienceOptions {
  label: string;
  attempts: number;
  backoffMs: number;
  timeoutMs: number;
  fallback?: () => Promise<unknown>;
}

function isRetryable(error: unknown): boolean {
  if (error !== null && typeof error === "object" && "retryable" in (error as Record<string, unknown>)) {
    if ((error as { retryable?: unknown }).retryable === true) return true;
  }
  if (error instanceof Error) {
    return /ETIMEDOUT|ECONNRESET|rate_limited|upstream|timeout/i.test(error.message);
  }
  if (typeof error === "string") {
    return /ETIMEDOUT|ECONNRESET|rate_limited|upstream|timeout/i.test(error);
  }
  return false;
}

function isPlatformError(error: unknown): boolean {
  return (
    error !== null &&
    typeof error === "object" &&
    "code" in (error as Record<string, unknown>) &&
    "class" in (error as Record<string, unknown>) &&
    "operatorDetail" in (error as Record<string, unknown>) &&
    "userMessage" in (error as Record<string, unknown>)
  );
}

export async function withResilience<T>(fn: () => Promise<T>, opts: ResilienceOptions): Promise<Result<T>> {
  // validation: attempts integer 1..10 inclusive
  if (!Number.isInteger(opts.attempts) || opts.attempts < 1 || opts.attempts > 10) {
    return err(
      makeError({
        class: "validation",
        code: "chassis.invalid_resilience_opts",
        userMessage: "Invalid resilience options.",
        operatorDetail: "withResilience: attempts must be 1..10 got " + opts.attempts,
        retryable: false,
      })
    );
  }
  if (typeof opts.backoffMs !== "number" || !Number.isFinite(opts.backoffMs) || opts.backoffMs < 0) {
    return err(
      makeError({
        class: "validation",
        code: "chassis.invalid_resilience_opts",
        userMessage: "Invalid resilience options.",
        operatorDetail: "withResilience: backoffMs must be >=0 got " + opts.backoffMs,
        retryable: false,
      })
    );
  }
  if (typeof opts.timeoutMs !== "number" || !Number.isFinite(opts.timeoutMs) || opts.timeoutMs < 0) {
    return err(
      makeError({
        class: "validation",
        code: "chassis.invalid_resilience_opts",
        userMessage: "Invalid resilience options.",
        operatorDetail: "withResilience: timeoutMs must be >=0 got " + opts.timeoutMs,
        retryable: false,
      })
    );
  }

  let attempt = 1;
  let lastError: unknown = null;

  while (attempt <= opts.attempts) {
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      let result: T;
      if (opts.timeoutMs > 0) {
        const timeoutPromise = new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            reject(
              makeError({
                class: "upstream_unavailable",
                code: "chassis.timeout",
                userMessage: "Operation timed out.",
                operatorDetail:
                  "withResilience:" + opts.label + " attempt " + attempt + " timed out after " + opts.timeoutMs + "ms",
                retryable: true,
              })
            );
          }, opts.timeoutMs);
        });
        result = (await Promise.race([fn(), timeoutPromise])) as T;
      } else {
        result = await fn();
      }
      if (timer !== null) clearTimeout(timer);
      return ok(result);
    } catch (error: unknown) {
      lastError = error;
      if (timer !== null) clearTimeout(timer);
      const retryable = isRetryable(error);
      if (!retryable && !opts.fallback && attempt === opts.attempts) {
        break;
      }
      if (attempt < opts.attempts) {
        const delay = opts.backoffMs * Math.pow(2, attempt - 1);
        const jitter = Math.floor(delay * 0.1 * (attempt % 3) / 3);
        const wait = delay + jitter;
        if (wait > 0) {
          await new Promise((r) => setTimeout(r, wait));
        }
      } else {
        break;
      }
    }
    attempt++;
  }

  // after loop: fallback if defined
  if (opts.fallback) {
    try {
      const fallbackResult = await opts.fallback();
      return ok(fallbackResult as T);
    } catch (e: unknown) {
      lastError = e;
    }
  }

  if (isPlatformError(lastError)) {
    return err(lastError as import("@fp/kernel").PlatformError);
  }
  return err(
    makeError({
      class: "upstream_unavailable",
      code: "chassis.resilience_failed",
      userMessage: "Operation failed after retries.",
      operatorDetail:
        "withResilience:" + opts.label + " failed after " + opts.attempts + " attempts lastError=" + String(lastError),
      retryable: true,
    })
  );
}
