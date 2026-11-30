import { describe, expect, it } from "vitest";
import { dayLogHead, specimenHead } from "../src/head.js";

describe("heads", () => {
  it("a draft specimen has no name, rank or lane", () => {
    expect(specimenHead({ id: "id-1", day_log_id: "id-9", created_at: "2026-11-24T09:00:00.000Z", photo_count: 0, state: "draft", lane: "", name: "", rank: "", sensitive: false })).toEqual({
      id: "id-1",
      ref: { dayLogId: "id-9", createdAt: "2026-11-24T09:00:00.000Z", photoCount: 0 },
      status: { identity: {}, flags: { state: "draft", sensitive: false } },
    });
  });

  it("a confirmed specimen has name, rank and lane", () => {
    expect(specimenHead({ id: "id-1", day_log_id: "id-9", created_at: "2026-11-24T09:00:00.000Z", photo_count: 2, state: "confirmed", lane: "on_device", name: "Betula pendula", rank: "species", sensitive: true })).toEqual({
      id: "id-1",
      ref: { dayLogId: "id-9", createdAt: "2026-11-24T09:00:00.000Z", photoCount: 2 },
      status: { identity: { name: "Betula pendula", rank: "species" }, flags: { state: "confirmed", lane: "on_device", sensitive: true } },
    });
  });

  it("a day-log head omits an empty place name", () => {
    expect(dayLogHead({ id: "id-1", name: "Morning walk", place_name: "", day: "2026-11-24T09:00:00.000Z", specimen_count: 3 })).toEqual({
      id: "id-1",
      label: { name: "Morning walk" },
      when: { day: "2026-11-24T09:00:00.000Z", specimenCount: 3 },
    });
    expect(dayLogHead({ id: "id-2", name: "Bog visit", place_name: "Pirkkala", day: "2026-11-23T09:00:00.000Z", specimen_count: 0 }).label).toEqual({ name: "Bog visit", placeName: "Pirkkala" });
  });

  it("a row with an unknown state throws", () => {
    expect(() => specimenHead({ id: "id-1", day_log_id: "id-9", created_at: "2026-11-24T09:00:00.000Z", photo_count: 0, state: "pressed", lane: "", name: "", rank: "", sensitive: false })).toThrow();
  });
});
