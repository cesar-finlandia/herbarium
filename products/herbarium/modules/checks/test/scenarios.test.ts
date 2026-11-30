import { describe, expect, it } from "vitest";
import { contract as vocab } from "../../vocab/contract/index.js";
import { contract as keys } from "../../keys/contract/index.js";
import { contract as rules } from "../../rules/contract/index.js";
import { contract as records } from "../../records/contract/index.js";
import { contract as circle } from "../../circle/contract/index.js";
import { contract as runs } from "../../runs/contract/index.js";
import { contract as places } from "../../places/contract/index.js";
import { contract as settings } from "../../settings/contract/index.js";
import { contract as workspace } from "../../workspace/contract/index.js";
import { contract as web } from "../../web/contract/index.js";
import { contract as android } from "../../android/contract/index.js";

describe("scaffold contracts", () => {
  it("every module contract reports a semantic version", () => {
    for (const c of [vocab, keys, rules, records, circle, runs, places, settings, workspace, web, android]) expect(c.version).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
