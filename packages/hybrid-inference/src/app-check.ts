export type AppCheckMode = "production" | "debug";

export interface AppCheckPort {
  getToken(limitedUse: boolean): Promise<string | null>;
}

export interface AppCheckStatus {
  mode: AppCheckMode;
  tokenOk: boolean;
  limitedUse: boolean;
  checkedAt: string;
  reason: string;
}

const REASON_OK = "App Check is on and a token was issued.";
const REASON_NO_TOKEN = "App Check issued no token; cloud calls will be refused.";
const REASON_FAILED = "The App Check check failed; cloud calls will be refused.";

export async function appCheckStatus(
  port: AppCheckPort,
  options: { mode: AppCheckMode; limitedUse: boolean; now: () => string },
): Promise<AppCheckStatus> {
  let tokenOk = false;
  let reason = REASON_FAILED;
  try {
    const token = await port.getToken(options.limitedUse);
    if (token === null) {
      reason = REASON_NO_TOKEN;
    } else {
      tokenOk = true;
      reason = REASON_OK;
    }
  } catch {
    tokenOk = false;
    reason = REASON_FAILED;
  }
  return {
    mode: options.mode,
    tokenOk,
    limitedUse: options.limitedUse,
    checkedAt: options.now(),
    reason,
  };
}
