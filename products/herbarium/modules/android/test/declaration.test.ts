import { describe, expect, it } from "vitest";
import { declaration } from "../src/declaration.js";

describe("declaration", () => {
  it("the declaration is a fresh copy on every call", () => {
    const first = declaration();
    const second = declaration();
    expect(first).toEqual(second);
    expect(first).not.toBe(second);
    expect(first.capabilities).not.toBe(second.capabilities);
    first.capabilities.push({ id: "mutated", useCases: [], scenarios: [] });
    expect(second.capabilities).toHaveLength(5);
  });

  it("the schema is 1 and the application id is a dotted lower-case id", () => {
    const decl = declaration();
    expect(decl.schema).toBe(1);
    expect(decl.applicationId).toMatch(/^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*)+$/);
  });
});
