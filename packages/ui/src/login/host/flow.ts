// @fp/ui login host flow - the sign-in state machine as a pure reducer
import type { FieldError, SignInPhase } from "../types.js";

export interface FlowState {
  phase: SignInPhase;
  email: string;
  errorMessage: string | null;
  retryAfterSeconds: number | null;
  resendInSeconds: number;
  /** An error that belongs to one field of the password form. */
  fieldError: FieldError | null;
  /** What the code form confirms: a sign-in code or a new account. */
  codeKind: "signin" | "signup";
  /** True once the inline confirmation was sent again from the not-confirmed state. */
  confirmationResent: boolean;
}

export type FlowEvent =
  | { type: "submitEmail"; email: string; kind?: "signin" | "signup" }
  | { type: "emailAccepted"; resendAfterSeconds: number }
  | { type: "submitPassword"; email: string; kind: "signin" | "signup" }
  | { type: "submitCode" }
  | { type: "submitSecondFactor" }
  | { type: "secondFactorRequired" }
  | { type: "verified" }
  | { type: "failed"; code: string; userMessage: string; retryAfterSeconds?: number; fieldError?: FieldError }
  | { type: "confirmationResent" }
  | { type: "tick" }
  | { type: "changeEmail" }
  | { type: "resend" };

export const initialFlow: FlowState = {
  phase: "idle",
  email: "",
  errorMessage: null,
  retryAfterSeconds: null,
  resendInSeconds: 0,
  fieldError: null,
  codeKind: "signin",
  confirmationResent: false,
};

export function reduceFlow(s: FlowState, e: FlowEvent): FlowState {
  switch (e.type) {
    case "submitEmail":
      return {
        ...s,
        phase: "sending",
        email: e.email,
        errorMessage: null,
        retryAfterSeconds: null,
        resendInSeconds: 0,
        fieldError: null,
        codeKind: e.kind ?? s.codeKind,
        confirmationResent: false,
      };
    case "emailAccepted":
      return { ...s, phase: "code", resendInSeconds: e.resendAfterSeconds, errorMessage: null, fieldError: null };
    case "submitPassword":
      return {
        ...s,
        phase: e.kind === "signup" ? "sending" : "signing_in",
        email: e.email,
        errorMessage: null,
        retryAfterSeconds: null,
        resendInSeconds: 0,
        fieldError: null,
        codeKind: e.kind,
        confirmationResent: false,
      };
    case "submitCode":
      return { ...s, phase: "verifying" };
    case "submitSecondFactor":
      return { ...s, phase: "second_factor_verifying", errorMessage: null };
    case "secondFactorRequired":
      return { ...s, phase: "second_factor", errorMessage: null, fieldError: null };
    case "verified":
      return { ...s, phase: "success" };
    case "confirmationResent":
      return { ...s, confirmationResent: true };
    case "failed": {
      if (e.code === "login.rate_limited")
        return { ...s, phase: "rate_limited", errorMessage: null, retryAfterSeconds: e.retryAfterSeconds ?? null, fieldError: null };
      if (e.code === "login.frozen")
        return { ...s, phase: "frozen", errorMessage: null, retryAfterSeconds: null, fieldError: null };
      if (e.code === "login.provider_unavailable" || e.code === "login.not_wired")
        return { ...s, phase: "provider_outage", errorMessage: null, retryAfterSeconds: null, fieldError: null };
      if (e.code === "login.invalid_second_factor")
        return { ...s, phase: "second_factor", errorMessage: e.userMessage, retryAfterSeconds: null };
      if (s.phase === "second_factor_verifying" || s.phase === "second_factor") {
        // A dead challenge (expired, used up) ends the second-factor step: the person starts the sign-in again.
        if (e.code === "login.invalid_proof" || e.code === "login.missing_flow_binding") {
          return { ...s, phase: "idle", errorMessage: e.userMessage, retryAfterSeconds: null, fieldError: null };
        }
        return { ...s, phase: "second_factor", errorMessage: e.userMessage, retryAfterSeconds: null };
      }
      if (e.code === "login.not_activated" || e.code === "login.invalid_credentials")
        return { ...s, phase: "not_activated", errorMessage: e.userMessage, retryAfterSeconds: null, fieldError: null, confirmationResent: false };
      if (e.code === "login.invalid_proof" || e.code === "login.missing_flow_binding")
        return { ...s, phase: "code", errorMessage: e.userMessage, retryAfterSeconds: null, fieldError: null };
      if (e.code === "login.password_rejected" || e.code === "login.signup_closed" || e.code === "login.invalid_email") {
        return {
          ...s,
          phase: "idle",
          errorMessage: e.fieldError === undefined ? e.userMessage : null,
          retryAfterSeconds: null,
          fieldError: e.fieldError ?? null,
        };
      }
      return {
        ...s,
        phase: s.phase === "verifying" ? "code" : "idle",
        errorMessage: e.userMessage,
        retryAfterSeconds: null,
        fieldError: null,
      };
    }
    case "tick":
      return { ...s, resendInSeconds: Math.max(0, s.resendInSeconds - 1) };
    case "changeEmail":
      return initialFlow;
    case "resend":
      return { ...s, phase: "sending" };
  }
}
