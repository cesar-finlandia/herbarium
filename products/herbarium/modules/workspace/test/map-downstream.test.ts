import { describe, expect, it } from "vitest";
import { err, makeError } from "@fp/kernel";
import { mapDownstream } from "../src/common.js";

describe("mapDownstream", () => {
  it("an unavailable service keeps its words under the platform's unavailable code", () => {
    const upstream = makeError({
      class: "upstream_unavailable",
      code: "runs.model_unavailable",
      userMessage: "The model on this device is not available.",
      operatorDetail: "runs.model_unavailable: test",
      retryable: true,
    });
    const mapped = mapDownstream(err(upstream) as { status: "error"; error: typeof upstream });
    expect(mapped.status).toBe("error");
    if (mapped.status !== "error") return;
    expect(mapped.error.code).toBe("module.unavailable");
    expect(mapped.error.class).toBe("upstream_unavailable");
    expect(mapped.error.userMessage).toBe("The model on this device is not available.");
    expect(mapped.error.retryable).toBe(true);
  });
});
