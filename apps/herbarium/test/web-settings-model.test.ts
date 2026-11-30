// Run from the repository root:
// pnpm product verify vitest apps/herbarium/test/web-settings-model.test.ts --expect 3
import { describe, expect, it } from "vitest";
import { DELETE_PHRASE, deletionReady, settingsErrors } from "../src/web-settings-model.js";

describe("herbarium settings and account model", () => {
  it("a cap above the limit has its sentence", () => {
    expect(settingsErrors({ dailyCloudCap: 120, operatorMax: 100 })).toEqual([
      "The daily cloud cap is at most 100.",
    ]);
    expect(settingsErrors({ dailyCloudCap: 100, operatorMax: 100 })).toEqual([]);
  });

  it("a negative cap has its sentence", () => {
    expect(settingsErrors({ dailyCloudCap: -1, operatorMax: 100 })).toEqual([
      "The daily cloud cap cannot be negative.",
    ]);
  });

  it("only the exact phrase enables deletion", () => {
    expect(DELETE_PHRASE).toBe("DELETE MY ACCOUNT");
    expect(deletionReady("DELETE MY ACCOUNT")).toBe(true);
    expect(deletionReady("delete my account")).toBe(false);
    expect(deletionReady("DELETE MY ACCOUNT ")).toBe(false);
  });
});
