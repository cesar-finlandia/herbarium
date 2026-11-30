import { describe, expect, it } from "vitest";
import type { ModuleContract } from "@fp/contract";
import { contract as workspaceContract } from "../../workspace/contract/index.js";
import { contract as keysContract } from "../../keys/contract/index.js";
import { contract as rulesContract } from "../../rules/contract/index.js";
import { contract as recordsContract } from "../../records/contract/index.js";
import { contract as circleContract } from "../../circle/contract/index.js";
import { contract as runsContract } from "../../runs/contract/index.js";
import { contract as placesContract } from "../../places/contract/index.js";
import { contract as settingsContract } from "../../settings/contract/index.js";
import { contract as webContract } from "../../web/contract/index.js";
import { contract as androidContract } from "../../android/contract/index.js";
import { contract as vocabContract } from "../../vocab/contract/index.js";
import { contract as checksContract } from "../../checks/contract/index.js";
import { TOPOLOGY } from "../../../src/compose.js";
import { makeHost } from "./support/host.js";

const AI_RESULT = {
  text: "",
  tokensIn: 1,
  tokensOut: 1,
  costMicros: 1,
  model: "fixture-model",
  provider: "fixture",
  cacheStatus: "miss",
} as const;

const KEY_TABLE =
  "Family: Betulaceae\nGenus: Betula\nSpecies: Betula pendula Roth | Silver birch\nleaf.length = 5 cm [morph]\nbark.colour = white [bark]";

const CONTRACTS: Record<string, ModuleContract> = {
  keys: keysContract,
  rules: rulesContract,
  records: recordsContract,
  circle: circleContract,
  runs: runsContract,
  places: placesContract,
  settings: settingsContract,
  workspace: workspaceContract,
  web: webContract,
  android: androidContract,
  vocab: vocabContract,
  checks: checksContract,
};

describe("checks isolation", () => {
  it("each module answers describe and health", async () => {
    const host = makeHost();
    for (const module of TOPOLOGY.modules) {
      const contract = CONTRACTS[module.id];
      if (!contract) throw new Error(`no contract tabled for ${module.id}`);
      const client = host.client("web", contract);
      const described = await client.describe({});
      expect(described.status, `${module.id} describe`).toBe("ok");
      const health = await client.health({});
      expect(health.status, `${module.id} health`).toBe("ok");
    }
  });

  it("each module writes only the entities its topology entry declares", async () => {
    const host = makeHost({
      "probe@on_device": { ...AI_RESULT, text: "available" },
      "probe@in_cloud": { ...AI_RESULT, text: "unreachable" },
      "extractor@on_device": {
        ...AI_RESULT,
        text: '{"traits": [{"trait": "leaf.length", "value": "5"}]}',
      },
      "extractor@in_cloud": {
        ...AI_RESULT,
        text: '{"traits": [{"trait": "leaf.length", "value": "5"}]}',
      },
    });
    // Record the entity names each module's scoped database port is asked for.
    const touched: Record<string, Set<string>> = {};
    for (const module of TOPOLOGY.modules) {
      const seen = new Set<string>();
      touched[module.id] = seen;
      const db = (
        host.contextOf(module.id) as unknown as {
          db: Record<string, (...args: never[]) => Promise<unknown>>;
        }
      ).db;
      for (const method of ["insert", "select", "update", "delete"]) {
        const original = db[method].bind(db);
        db[method] = (async (...args: never[]) => {
          seen.add(String(args[0] ?? "?"));
          return original(...args);
        }) as never;
      }
    }
    // Drive a real flow through the composition root: import, day log,
    // capture, identify, confirm, outing.
    const web = host.client("web", workspaceContract);
    const imported = await web.import_key({
      opId: "op-1",
      title: "Nordic key",
      region: "Nordics",
      licence: "CC0-1.0",
      attribution: "By A. Uthor.",
      content: KEY_TABLE,
    });
    expect(imported.status).toBe("ok");
    if (imported.status !== "ok") throw new Error("import_key setup failed");
    const minted = await web.start_day_log({
      opId: "op-2",
      name: "label",
      placeName: "label",
      day: "2026-11-24T09:00:00.000Z",
    });
    expect(minted.status).toBe("ok");
    if (minted.status !== "ok") throw new Error("start_day_log setup failed");
    const captured = await web.capture_specimen({
      opId: "op-3",
      dayLogId: minted.value.dayLog.id,
      photos: [{ ref: "label", organ: "leaf", size: { width: 1, height: 1 } }],
      sensitive: true,
      latE5: 1,
      lonE5: 1,
    });
    expect(captured.status).toBe("ok");
    if (captured.status !== "ok") throw new Error("capture_specimen setup failed");
    const identified = await web.identify_specimen({
      opId: "op-4",
      specimenId: captured.value.specimen.id,
    });
    expect(identified.status).toBe("ok");
    if (identified.status !== "ok") throw new Error("identify_specimen setup failed");
    const confirmed = await web.confirm_record({
      opId: "op-5",
      specimenId: captured.value.specimen.id,
      taxonId: identified.value.candidates[0]?.names.taxonId ?? "id-1",
      rank: identified.value.rank ?? "species",
    });
    expect(confirmed.status).toBe("ok");
    if (confirmed.status !== "ok") throw new Error("confirm_record setup failed");
    const outing = await web.manage_outing({
      opId: "op-6",
      dayLogId: minted.value.dayLog.id,
      targets: ["label"],
    });
    expect(outing.status).toBe("ok");
    if (outing.status !== "ok") throw new Error("manage_outing setup failed");

    for (const module of TOPOLOGY.modules) {
      const declared = new Set<string>(module.entities as string[]);
      const extra = [...(touched[module.id] ?? [])].filter((entity) => !declared.has(entity));
      expect(extra, `${module.id} touches undeclared entities`).toEqual([]);
    }
  });

  it("a call through an undeclared edge is refused by the host", async () => {
    const host = makeHost();
    // The topology declares no edge from circle to keys, so the host must
    // refuse even a schema-valid call before any provider runs.
    const refused = await host.client("circle", keysContract).import_key({
      opId: "op-1",
      title: "Nordic key",
      region: "Nordics",
      licence: "CC0-1.0",
      attribution: "By A. Uthor.",
      content: KEY_TABLE,
    });
    expect(refused.status).toBe("error");
    if (refused.status !== "error") throw new Error("undeclared edge call expected to be refused");
    expect(refused.error.code).toBe("module.undeclared_edge");
  });
});
