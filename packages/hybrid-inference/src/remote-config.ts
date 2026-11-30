export interface RemoteConfigPort {
  fetchAndActivate(): Promise<boolean>;
  getString(key: string): string;
}

export interface RemoteSettings {
  model: string;
  cloudPaused: boolean;
  limitedUseTokens: boolean;
  source: "remote" | "default";
}

export const REMOTE_KEYS = {
  model: "model_name",
  paused: "cloud_paused",
  limitedUse: "limited_use_tokens",
} as const;

const MODEL_PATTERN = /^[a-z0-9][a-z0-9.-]{2,59}$/;

export async function remoteConfigModel(
  port: RemoteConfigPort,
  defaults: { model: string },
): Promise<RemoteSettings> {
  let source: RemoteSettings["source"];
  try {
    await port.fetchAndActivate();
    source = "remote";
  } catch {
    source = "default";
  }
  const rawModel = port.getString(REMOTE_KEYS.model);
  const model = MODEL_PATTERN.test(rawModel) ? rawModel : defaults.model;
  return {
    model,
    cloudPaused: port.getString(REMOTE_KEYS.paused) === "true",
    limitedUseTokens: port.getString(REMOTE_KEYS.limitedUse) === "true",
    source,
  };
}
