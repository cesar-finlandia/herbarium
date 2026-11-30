import { describe, expect, it } from "vitest";
import { z } from "zod";
import * as vocab from "../contract/index.js";
import {
  ActivityKind,
  Candidate,
  Fit,
  IssueRule,
  Lane,
  Mode,
  Organ,
  Provenance,
  Rank,
  Severity,
  SpecimenHead,
  SpecimenState,
  Str,
  TaxonBody,
  Text,
  TraitValue,
} from "../contract/index.js";

const TS = "2024-03-01T10:00:00.000Z";

describe("vocabulary", () => {
  it("the enumerations have exactly the members of the specification: Lane on_device and in_cloud, Mode of four names, Rank species genus family, Organ of seven names, SpecimenState of five names, ActivityKind of five names, IssueRule of five names, Severity error and warning", () => {
    expect(Lane.options).toEqual(["on_device", "in_cloud"]);
    expect(Mode.options).toEqual(["prefer_on_device", "only_on_device", "prefer_in_cloud", "only_in_cloud"]);
    expect(Rank.options).toEqual(["species", "genus", "family"]);
    expect(Organ.options).toEqual(["leaf", "flower", "fruit", "stem", "bark", "whole_plant", "habitat"]);
    expect(SpecimenState.options).toEqual(["draft", "tied", "awaiting", "confirmed", "rejected"]);
    expect(ActivityKind.options).toEqual(["agent", "comment", "suggestion", "validation", "confirmation"]);
    expect(IssueRule.options).toEqual(["required_traits", "admits_one_key", "verdict_cited", "confirmation_present", "provenance_stated"]);
    expect(Severity.options).toEqual(["error", "warning"]);
  });

  it("a text of 201 characters is refused by Str and a text of 2001 characters is refused by Text", () => {
    expect(Str.safeParse("x".repeat(201)).success).toBe(false);
    expect(Str.safeParse("x".repeat(200)).success).toBe(true);
    expect(Text.safeParse("x".repeat(2001)).success).toBe(false);
    expect(Text.safeParse("x".repeat(2000)).success).toBe(true);
  });

  it("an object with an unknown key is refused by SpecimenHead, Provenance and Candidate", () => {
    const head = {
      id: "s1",
      ref: { dayLogId: "d1", createdAt: TS, photoCount: 2 },
      status: { identity: {}, flags: { state: "draft", sensitive: false } },
    };
    const provenance = {
      via: { lane: "on_device", model: "m" },
      cost: { costMicros: 5 },
      at: TS,
    };
    const candidate = {
      names: { taxonId: "t1", name: "Quercus robur", authority: "L." },
      meta: { family: "Fagaceae" },
      fit: { agree: 3, total: 5, unseen: [] },
    };
    expect(SpecimenHead.safeParse(head).success).toBe(true);
    expect(Provenance.safeParse(provenance).success).toBe(true);
    expect(Candidate.safeParse(candidate).success).toBe(true);
    expect(SpecimenHead.safeParse({ ...head, extra: 1 }).success).toBe(false);
    expect(Provenance.safeParse({ ...provenance, extra: 1 }).success).toBe(false);
    expect(Candidate.safeParse({ ...candidate, extra: 1 }).success).toBe(false);
  });

  it("a list of 51 entries is refused by the array fields of Fit and TraitValue lists in the contract examples", () => {
    const fit = { agree: 3, total: 5, unseen: Array.from({ length: 51 }, (_, i) => `trait-${i}`) };
    expect(Fit.safeParse({ ...fit, unseen: fit.unseen.slice(0, 50) }).success).toBe(true);
    expect(Fit.safeParse(fit).success).toBe(false);
    const traits = Array.from({ length: 51 }, (_, i) => ({ trait: `t${i}`, value: `v${i}` }));
    expect(TraitValue.safeParse(traits[0]).success).toBe(true);
    expect(TaxonBody.safeParse({ traits: traits.slice(0, 50), similar: [], }).success).toBe(true);
    expect(TaxonBody.safeParse({ traits, similar: [] }).success).toBe(false);
  });

  it("every shape of the vocabulary has at most 3 fields", () => {
    const shapes: Array<{ name: string; keys: string[] }> = [];
    for (const [name, value] of Object.entries(vocab)) {
      if (value instanceof z.ZodObject) shapes.push({ name, keys: Object.keys(value.shape) });
    }
    expect(shapes.length).toBeGreaterThanOrEqual(47);
    for (const { name, keys } of shapes) {
      expect(keys.length, name).toBeLessThanOrEqual(3);
    }
  });
});
