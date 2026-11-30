import { describe, expect, it } from "vitest";
import { sensitivePolicy } from "../src/op-sensitive-policy.js";
import { moduleContext } from "./support/context.js";

describe("sensitivePolicy", () => {
  it("a sensitive specimen forbids coordinates, the cloud and sharing", async () => {
    const result = await sensitivePolicy(moduleContext("places"), {
      sensitive: true,
    });
    expect(result).toEqual({
      status: "ok",
      value: { keepCoordinates: false, allowCloud: false, shareCoordinates: false },
    });
  });

  it("an ordinary specimen allows all three", async () => {
    const result = await sensitivePolicy(moduleContext("places"), {
      sensitive: false,
    });
    expect(result).toEqual({
      status: "ok",
      value: { keepCoordinates: true, allowCloud: true, shareCoordinates: true },
    });
  });
});
