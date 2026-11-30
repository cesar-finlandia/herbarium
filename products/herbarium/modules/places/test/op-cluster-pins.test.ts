import { describe, expect, it } from "vitest";
import { clusterPins } from "../src/op-cluster-pins.js";
import { moduleContext } from "./support/context.js";

function pin(specimenId: string, cell: string): {
  specimenId: string;
  where: { cell: string; coarse: boolean };
  state: "draft";
} {
  return { specimenId, where: { cell, coarse: false }, state: "draft" };
}

describe("clusterPins", () => {
  it("two pins in one cell at a low zoom form one cluster", async () => {
    const result = await clusterPins(moduleContext("places"), {
      pins: [pin("id-1", "g1000:4500:2300"), pin("id-2", "g1000:4501:2301")],
      zoom: 1,
    });
    expect(result).toEqual({
      status: "ok",
      value: { clusters: 1, cells: ["g8192000:0:0"] },
    });
  });

  it("pins far apart form no cluster", async () => {
    const result = await clusterPins(moduleContext("places"), {
      pins: [pin("id-1", "g1000:0:0"), pin("id-2", "g1000:17000:35000")],
      zoom: 1,
    });
    expect(result).toEqual({ status: "ok", value: { clusters: 0, cells: [] } });
  });

  it("a high zoom splits a cluster into single pins", async () => {
    const result = await clusterPins(moduleContext("places"), {
      pins: [pin("id-1", "g1000:4500:2300"), pin("id-2", "g1000:4501:2301")],
      zoom: 14,
    });
    expect(result).toEqual({ status: "ok", value: { clusters: 0, cells: [] } });
  });

  it("a cell that does not parse is skipped", async () => {
    const result = await clusterPins(moduleContext("places"), {
      pins: [
        pin("id-1", "label"),
        pin("id-2", "g1000:4500:2300"),
        pin("id-3", "g1000:4501:2301"),
      ],
      zoom: 1,
    });
    expect(result).toEqual({
      status: "ok",
      value: { clusters: 1, cells: ["g8192000:0:0"] },
    });
  });

  it("the cells are sorted", async () => {
    const result = await clusterPins(moduleContext("places"), {
      pins: [
        pin("id-3", "g1000:17000:35000"),
        pin("id-4", "g1000:17001:35001"),
        pin("id-1", "g1000:0:0"),
        pin("id-2", "g1000:1:1"),
      ],
      zoom: 1,
    });
    expect(result).toEqual({
      status: "ok",
      value: { clusters: 2, cells: ["g8192000:0:0", "g8192000:2:4"] },
    });
  });
});
