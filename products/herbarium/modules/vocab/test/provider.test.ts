import { describe, expect, it } from "vitest";
import { provider } from "../src/provider.js";
import { moduleContext } from "./support/context.js";

describe("vocab provider", () => {
  it("the vocabulary module offers no operations", () => {
    expect(provider(moduleContext("vocab")).operations).toEqual({});
  });
});
