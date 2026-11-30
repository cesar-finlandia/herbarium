"use client";
import * as React from "react";
import { AccountSecurityPage } from "../AccountSecurityPage.js";
import { StepUpPanel } from "../StepUpPanel.js";
import { LOGIN_STRINGS_EN } from "../strings.js";
import { LOGIN_STRINGS_ES } from "../strings.es.js";
import type { LoginStrings } from "../strings.js";
import { runRegistration } from "../passkey.js";
import { createLoginClient, type ApiResult, type LoginApiError } from "./client.js";
import type { HostBaseProps } from "./LoginHost.js";
import type { PasskeyItem, ProviderItem, SessionItem, TotpEnrolment } from "../types.js";

function messageFor(strings: LoginStrings, e: LoginApiError): string {
  return strings.errors[e.code] ?? e.userMessage;
}

function parseMethods(methods: string[] | undefined): ("passkey" | "email_code")[] {
  if (methods !== undefined) {
    const out: ("passkey" | "email_code")[] = [];
    if (methods.includes("passkey")) out.push("passkey");
    if (methods.includes("email_code")) out.push("email_code");
    if (out.length > 0) return out;
  }
  return ["passkey", "email_code"];
}

interface LoadedAccount {
  email: string;
  passkeys: PasskeyItem[];
  providers: ProviderItem[];
  sessions: SessionItem[];
  pendingEmailChange: { newEmailMasked: string; effectiveAt: Date | null } | null;
  googleAvailable: boolean;
  microsoftAvailable: boolean;
  hasPassword: boolean;
  passwordAvailable: boolean;
  totp: { available: boolean; enrolled: boolean; recoveryCodesRemaining: number };
}

function asRecord(v: unknown): Record<string, unknown> {
  return typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};
}

function mapAccount(v: Record<string, unknown>): LoadedAccount {
  const passkeys = Array.isArray(v.passkeys) ? v.passkeys : [];
  const providers = Array.isArray(v.providers) ? v.providers : [];
  const sessions = Array.isArray(v.sessions) ? v.sessions : [];
  const pending = asRecord(v.pendingEmailChange);
  return {
    email: typeof v.email === "string" ? v.email : "",
    passkeys: passkeys.map((k) => {
      const r = asRecord(k);
      return {
        credentialId: typeof r.credentialId === "string" ? r.credentialId : "",
        name: typeof r.name === "string" ? r.name : "",
        createdAt: new Date(typeof r.createdAt === "string" ? r.createdAt : 0),
        lastUsedAt: typeof r.lastUsedAt === "string" ? new Date(r.lastUsedAt) : null,
      };
    }),
    providers: providers.map((p) => {
      const r = asRecord(p);
      return {
        provider: r.provider === "microsoft" ? ("microsoft" as const) : ("google" as const),
        emailAtProvider: typeof r.emailAtProvider === "string" ? r.emailAtProvider : "",
      };
    }),
    sessions: sessions.map((s) => {
      const r = asRecord(s);
      return {
        sessionId: typeof r.sessionId === "string" ? r.sessionId : "",
        browserSummary: typeof r.browserSummary === "string" ? r.browserSummary : "",
        country: typeof r.country === "string" ? r.country : null,
        createdAt: new Date(typeof r.createdAt === "string" ? r.createdAt : 0),
        lastSeenAt: new Date(typeof r.lastSeenAt === "string" ? r.lastSeenAt : 0),
        current: r.current === true,
      };
    }),
    pendingEmailChange:
      typeof pending.newEmailMasked === "string"
        ? {
            newEmailMasked: pending.newEmailMasked,
            effectiveAt: typeof pending.effectiveAt === "string" ? new Date(pending.effectiveAt) : null,
          }
        : null,
    googleAvailable: v.googleAvailable === true,
    microsoftAvailable: v.microsoftAvailable === true,
    hasPassword: v.hasPassword === true,
    passwordAvailable: v.passwordAvailable === true,
    totp: {
      available: asRecord(v.totp).available === true,
      enrolled: asRecord(v.totp).enrolled === true,
      recoveryCodesRemaining: typeof asRecord(v.totp).recoveryCodesRemaining === "number" ? (asRecord(v.totp).recoveryCodesRemaining as number) : 0,
    },
  };
}

interface StepUpState {
  methods: ("passkey" | "email_code")[];
  phase: "choose" | "sending" | "code" | "verifying" | "failed";
  errorMessage: string | null;
  resendInSeconds: number;
}

export function AccountSecurityHost(props: HostBaseProps & { afterDelete?: string }): JSX.Element {
  const strings = props.lang === "es" ? LOGIN_STRINGS_ES : LOGIN_STRINGS_EN;
  const navigate = props.navigate ?? ((url: string) => window.location.assign(url));
  const client = React.useMemo(
    () => createLoginClient({ ...(props.base !== undefined ? { base: props.base } : {}), ...(props.fetchImpl !== undefined ? { fetch: props.fetchImpl } : {}) }),
    [props.base, props.fetchImpl],
  );
  const [account, setAccount] = React.useState<LoadedAccount | null>(null);
  const [busy, setBusy] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [stepUp, setStepUp] = React.useState<StepUpState | null>(null);
  const [pending, setPending] = React.useState<(() => void) | null>(null);
  const [emailChange, setEmailChange] = React.useState<{ changeId: string; newEmail: string } | null>(null);
  const [enrolment, setEnrolment] = React.useState<TotpEnrolment | null>(null);
  const [recoveryCodes, setRecoveryCodes] = React.useState<string[] | null>(null);
  const [passwordLinkSent, setPasswordLinkSent] = React.useState(false);

  const load = React.useCallback(async (): Promise<boolean> => {
    const r = await client.account();
    if (!r.ok) {
      setError(messageFor(strings, r.error));
      return false;
    }
    setAccount(mapAccount(r.value));
    return true;
  }, [client, strings]);

  React.useEffect(() => {
    let live = true;
    setBusy(true);
    load().finally(() => {
      if (live) setBusy(false);
    });
    return () => {
      live = false;
    };
  }, [load]);

  // `onValue` is the continuation of the original action: a step-up retry runs it too, so a gated export or delete still finishes.
  const guarded = async <T,>(
    action: () => Promise<ApiResult<T>>,
    onValue?: (value: T) => void,
    onError?: (error: LoginApiError) => boolean,
  ): Promise<T | null> => {
    setBusy(true);
    try {
      const r = await action();
      if (!r.ok) {
        if (r.error.code === "login.step_up_required") {
          setPending(() => () => {
            void guarded(action, onValue, onError);
          });
          setStepUp({ methods: parseMethods(r.error.methods), phase: "choose", errorMessage: null, resendInSeconds: 0 });
          return null;
        }
        if (onError?.(r.error) === true) return null;
        setError(messageFor(strings, r.error));
        return null;
      }
      await load();
      onValue?.(r.value);
      return r.value;
    } finally {
      setBusy(false);
    }
  };

  const completeStepUp = (): void => {
    const run = pending;
    setPending(null);
    setStepUp(null);
    if (run) run();
  };

  const failStepUp = (m: string): void => {
    setStepUp((s) => (s ? { ...s, phase: "failed", errorMessage: m } : s));
  };

  const onSendCode = (): void => {
    setStepUp((s) => (s ? { ...s, phase: "sending" } : s));
    if (emailChange !== null) {
      const { newEmail } = emailChange;
      client.changeEmailStart(newEmail).then((r) => {
        if (!r.ok) failStepUp(messageFor(strings, r.error));
        else {
          setEmailChange({ changeId: r.value.changeId, newEmail });
          setStepUp((s) => (s ? { ...s, phase: "code", resendInSeconds: r.value.resendAfterSeconds } : s));
        }
      });
      return;
    }
    client.stepUpEmailStart().then((r) => {
      if (!r.ok) failStepUp(messageFor(strings, r.error));
      else setStepUp((s) => (s ? { ...s, phase: "code", resendInSeconds: r.value.resendAfterSeconds } : s));
    });
  };

  const onSubmitStepCode = (raw: string): void => {
    const code = raw.replace(/[\s-]/g, "");
    setStepUp((s) => (s ? { ...s, phase: "verifying" } : s));
    if (emailChange !== null) {
      const { changeId } = emailChange;
      client.changeEmailConfirm(changeId, code).then((r) => {
        if (!r.ok) failStepUp(messageFor(strings, r.error));
        else {
          setEmailChange(null);
          setStepUp(null);
          setBusy(true);
          load().finally(() => setBusy(false));
        }
      });
      return;
    }
    client.stepUpEmailVerify(code).then((r) => {
      if (!r.ok) failStepUp(messageFor(strings, r.error));
      else completeStepUp();
    });
  };

  const stepUpCeremony = {
    getOptions: async (): Promise<Record<string, unknown>> => {
      const r = await client.stepUpPasskeyOptions();
      if (!r.ok) throw new Error(messageFor(strings, r.error));
      return r.value.options;
    },
    submit: async (resp: unknown): Promise<void> => {
      const r = await client.stepUpPasskeyVerify(resp);
      if (!r.ok) throw new Error(messageFor(strings, r.error));
      completeStepUp();
    },
  };

  const doEmailChange = (newEmail: string): void => {
    setBusy(true);
    client.changeEmailStart(newEmail).then((r) => {
      setBusy(false);
      if (!r.ok) {
        if (r.error.code === "login.step_up_required") {
          setPending(() => () => doEmailChange(newEmail));
          setStepUp({ methods: parseMethods(r.error.methods), phase: "choose", errorMessage: null, resendInSeconds: 0 });
          return;
        }
        setError(messageFor(strings, r.error));
        return;
      }
      setEmailChange({ changeId: r.value.changeId, newEmail });
      setStepUp({ methods: ["email_code"], phase: "code", errorMessage: null, resendInSeconds: r.value.resendAfterSeconds });
    });
  };

  const onAddPasskey = (): void => {
    const ceremony = {
      getOptions: async (): Promise<Record<string, unknown>> => {
        const r = await client.registerOptions();
        if (!r.ok) throw new Error(messageFor(strings, r.error));
        return r.value.options;
      },
      submit: async (resp: unknown): Promise<void> => {
        const r = await client.registerVerify(resp);
        if (!r.ok) throw new Error(messageFor(strings, r.error));
      },
    };
    setBusy(true);
    runRegistration(ceremony).then(
      () => {
        load().finally(() => setBusy(false));
      },
      (e: unknown) => {
        setError(e instanceof Error ? e.message : strings.passkeyFailed);
        setBusy(false);
      },
    );
  };

  const onLinkMicrosoft = (): void => {
    const base = props.base ?? "/api/login";
    const here = typeof window !== "undefined" ? window.location.pathname : "/";
    navigate(base + "/microsoft/link?returnTo=" + encodeURIComponent(here.startsWith("/") ? here : "/"));
  };

  const onTotpConfirm = (code: string): void => {
    setEnrolment((e) => (e === null ? e : { ...e, phase: "verifying", errorMessage: null }));
    void guarded(
      () => client.totpEnrolConfirm(code),
      (v) => {
        setEnrolment(null);
        setRecoveryCodes(v.recoveryCodes);
      },
      (error) => {
        setEnrolment((e) => (e === null ? e : { ...e, phase: "failed", errorMessage: messageFor(strings, error) }));
        return true;
      },
    );
  };

  const data = account ?? {
    email: "",
    passkeys: [],
    providers: [],
    sessions: [],
    pendingEmailChange: null,
    googleAvailable: false,
    microsoftAvailable: false,
    hasPassword: false,
    passwordAvailable: false,
    totp: { available: false, enrolled: false, recoveryCodesRemaining: 0 },
  };

  return (
    <>
      <AccountSecurityPage
        email={data.email}
        passkeys={data.passkeys}
        providers={data.providers}
        googleAvailable={data.googleAvailable}
        microsoftAvailable={data.microsoftAvailable}
        onLinkMicrosoft={onLinkMicrosoft}
        onUnlinkMicrosoft={() => {
          void guarded(() => client.unlinkMicrosoft());
        }}
        password={{
          available: data.passwordAvailable,
          hasPassword: data.hasPassword,
          linkSent: passwordLinkSent,
          onSendLink: () => {
            void guarded(() => client.passwordForgot(data.email), () => setPasswordLinkSent(true));
          },
        }}
        totp={{
          available: data.totp.available,
          enrolled: data.totp.enrolled,
          recoveryCodesRemaining: data.totp.recoveryCodesRemaining,
          enrolment,
          recoveryCodes,
          onStart: () => {
            void guarded(
              () => client.totpEnrolStart(),
              (v) => setEnrolment({ secret: v.secret, otpauthUri: v.otpauthUri, phase: "ready", errorMessage: null }),
            );
          },
          onConfirm: onTotpConfirm,
          onCancel: () => setEnrolment(null),
          onDisable: () => {
            void guarded(() => client.totpDisable());
          },
          onRegenerate: () => {
            void guarded(() => client.totpRegenerate(), (v) => setRecoveryCodes(v.recoveryCodes));
          },
          onRecoveryCodesSaved: () => setRecoveryCodes(null),
        }}
        sessions={data.sessions}
        pendingEmailChange={data.pendingEmailChange}
        busy={busy}
        errorMessage={error}
        onAddPasskey={onAddPasskey}
        onRenamePasskey={(id, name) => {
          void guarded(() => client.renamePasskey(id, name));
        }}
        onRemovePasskey={(id) => {
          void guarded(() => client.revokePasskey(id));
        }}
        onUnlinkGoogle={() => {
          void guarded(() => client.unlinkGoogle());
        }}
        onRevokeSession={(id) => {
          void guarded(() => client.revokeSession(id));
        }}
        onSignOutOthers={() => {
          void guarded(() => client.revokeOthers());
        }}
        onSignOutEverywhere={() => {
          void guarded(() => client.signOutEverywhere());
        }}
        onChangeEmail={doEmailChange}
        onExport={() => {
          void guarded(() => client.accountExport(), (v) => {
            const blob = new Blob([JSON.stringify(v)], { type: "application/json" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = "account-export.json";
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
          });
        }}
        onDeleteAccount={() => {
          void guarded(() => client.deleteAccount(), () => navigate(props.afterDelete ?? "/signin"));
        }}
        strings={strings}
      />
      {stepUp !== null ? (
        <StepUpPanel
          open
          methods={stepUp.methods}
          phase={stepUp.phase}
          errorMessage={stepUp.errorMessage}
          resendInSeconds={stepUp.resendInSeconds}
          passkey={stepUpCeremony}
          onSendCode={onSendCode}
          onSubmitCode={onSubmitStepCode}
          onClose={() => {
            setStepUp(null);
            setPending(null);
            setEmailChange(null);
          }}
          onPasskeyFailed={failStepUp}
          strings={strings}
        />
      ) : null}
    </>
  );
}
