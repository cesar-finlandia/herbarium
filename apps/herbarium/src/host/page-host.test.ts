import { describe, expect, it } from "vitest";
import type { RemoteConfigPort } from "@fp/hybrid-inference";
import { PAGE_HOST_DEFAULT_CLOUD_MODEL, remoteSettingsWithTimeout } from "./page-host.js";

const hanging: RemoteConfigPort = {
  fetchAndActivate: () => new Promise<boolean>(() => {}),
  getString: () => "",
};

const instant: RemoteConfigPort = {
  fetchAndActivate: async () => true,
  getString: (key) => (key === "model_name" ? "test-model-1" : key === "cloud_paused" ? "true" : ""),
};

describe("remoteSettingsWithTimeout", () => {
  it("answers the defaults when remote config never resolves (E2E-43 F-43-06)", async () => {
    const settings = await remoteSettingsWithTimeout(
      hanging,
      { model: PAGE_HOST_DEFAULT_CLOUD_MODEL },
      50,
    );
    expect(settings).toEqual({
      model: PAGE_HOST_DEFAULT_CLOUD_MODEL,
      cloudPaused: false,
      limitedUseTokens: false,
      source: "default",
    });
  });

  it("answers the remote values when remote config resolves in time", async () => {
    const settings = await remoteSettingsWithTimeout(
      instant,
      { model: PAGE_HOST_DEFAULT_CLOUD_MODEL },
      5_000,
    );
    expect(settings.model).toBe("test-model-1");
    expect(settings.cloudPaused).toBe(true);
    expect(settings.source).toBe("remote");
  });
});
