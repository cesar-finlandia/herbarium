import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { err, makeError, ok } from "@fp/kernel";
import { contract as keysContract } from "../../keys/contract/index.js";
import { contract as recordsContract } from "../../records/contract/index.js";
import { contract as rulesContract } from "../../rules/contract/index.js";
import { shareCard } from "../src/op-share-card.js";
import { moduleContext } from "./support/context.js";

const traits = [{ trait: "leaf", value: "lobed" }];

function head(state: "draft" | "confirmed", name?: string, sensitive = false): object {
  const identity: Record<string, string> = {};
  if (name !== undefined) identity["name"] = name;
  identity["rank"] = "species";
  return {
    id: "sp-1",
    ref: { dayLogId: "dl-1", createdAt: "2026-11-24T09:00:00.000Z", photoCount: 1 },
    status: { identity, flags: { state, sensitive } },
  };
}

function harness(record: { detail: object; events: object[] }): {
  ctx: ReturnType<typeof moduleContext>;
  seen: unknown[];
} {
  const seen: unknown[] = [];
  const records = createContractDouble(recordsContract);
  const keys = createContractDouble(keysContract);
  const rules = createContractDouble(rulesContract);
  records.operations.get_record = async (input) => {
    seen.push(input);
    if ((input as { specimenId: string }).specimenId === "sp-missing") {
      return err(
        makeError({
          class: "not_found",
          code: "records.not_found",
          userMessage: "The record does not exist for this account.",
          operatorDetail: "records.not_found: gone",
          retryable: false,
        }),
      );
    }
    return ok(structuredClone(record));
  };
  records.operations.list_day_logs = async () =>
    ok({
      items: [
        {
          id: "dl-1",
          label: { name: "Morning walk" },
          when: { day: "2026-11-24T09:00:00.000Z", specimenCount: 2 },
        },
      ],
      nextCursor: "cursor-1",
    });
  records.operations.record_counts = async () => ok({ records: 2, species: 1, tiesResolved: 0 });
  records.operations.list_records = async () =>
    ok({
      items: [head("confirmed", "Oak"), head("draft")],
      nextCursor: "cursor-1",
    });
  keys.operations.search_taxa = async () =>
    ok({
      items: [
        {
          id: "tx-1",
          names: { name: "Oak", authority: "L.", commonName: "Oak" },
          facts: { rank: "species", family: "Fagaceae", stats: { photoCount: 1, hasStatus: true } },
        },
      ],
      nextCursor: "cursor-1",
    });
  keys.operations.get_species = async (input) =>
    ok({
      page: {
        head: {
          id: (input as { taxonId: string }).taxonId,
          names: { name: "Oak", authority: "L.", commonName: "Oak" },
          facts: { rank: "species", family: "Fagaceae", stats: { photoCount: 1, hasStatus: true } },
        },
        body: { traits, similar: [], description: "A tree." },
        credits: [`CC-BY key for ${(input as { taxonId: string }).taxonId}`],
      },
    });
  rules.operations.admit_rank = async () =>
    ok({
      rank: "species",
      tie: false,
      candidates: [
        {
          names: { taxonId: "tx-a", name: "Oak", authority: "L." },
          meta: { family: "Fagaceae" },
          fit: { agree: 2, total: 2, unseen: [] },
        },
        {
          names: { taxonId: "tx-b", name: "Beech", authority: "L." },
          meta: { family: "Fagaceae" },
          fit: { agree: 1, total: 2, unseen: [] },
        },
      ],
    });
  rules.operations.compose_plate = async () =>
    ok({
      differing: [{ trait: "leaf", values: { a: "lobed", b: "smooth" }, section: "Leaves" }],
      citations: [],
    });
  return { ctx: moduleContext("workspace", { records, keys, rules }), seen };
}

const confirmed = {
  detail: { head: head("confirmed", "Oak"), body: { photos: [], traits, lineage: [] } },
  events: [
    {
      id: "ev-1",
      who: { kind: "agent", actor: "id", at: "2026-11-24T09:00:00.000Z" },
      what: { text: "identified on_device", specimenId: "sp-1" },
    },
  ],
};

async function stored(ctx: ReturnType<typeof moduleContext>, cardRef: string): Promise<never> {
  const got = await ctx.files.get(cardRef as never);
  if (got.status !== "ok") throw new Error("card was not stored");
  return JSON.parse(new TextDecoder().decode(got.value)) as never;
}

describe("share_card", () => {
  it("a record card holds the name, lane, traits and credits and no location", async () => {
    const h = harness(confirmed);
    const out = await shareCard(h.ctx, { specimenId: "sp-1", kind: "record" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.hasCoordinates).toBe(false);
    const doc = (await stored(h.ctx, out.value.cardRef)) as {
      kind: string;
      title: string;
      lines: string[];
      credits: string[];
    };
    expect(doc.kind).toBe("record");
    expect(doc.title).toBe("Oak");
    expect(doc.lines).toContain("rank: species");
    expect(doc.lines).toContain("lane: on_device");
    expect(doc.lines).toContain("leaf: lobed");
    expect(doc.lines).toContain("CC-BY key for tx-1");
    expect(doc.lines).toContain("Identified with an on-device first workflow.");
    expect(Object.keys(doc).sort()).toEqual(["credits", "kind", "lines", "title"]);
  });

  it("a plate card holds the differing traits", async () => {
    const h = harness(confirmed);
    const out = await shareCard(h.ctx, { specimenId: "sp-1", kind: "plate" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    const doc = (await stored(h.ctx, out.value.cardRef)) as { title: string; lines: string[] };
    expect(doc.title).toBe("Comparison plate");
    expect(doc.lines).toContain("leaf: lobed / smooth");
    expect(doc.lines).toContain("CC-BY key for tx-a");
    expect(doc.lines).toContain("CC-BY key for tx-b");
  });

  it("a day card holds the counts", async () => {
    const h = harness(confirmed);
    const out = await shareCard(h.ctx, { specimenId: "sp-1", kind: "day" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    const doc = (await stored(h.ctx, out.value.cardRef)) as { title: string; lines: string[] };
    expect(doc.title).toBe("Morning walk");
    expect(doc.lines).toContain("records: 2");
    expect(doc.lines).toContain("species: 1");
    expect(doc.lines).toContain("Oak");
  });

  it("a sensitive record card carries no coordinates", async () => {
    const h = harness({
      detail: {
        head: head("draft", undefined, true),
        body: { photos: [], traits, lineage: [] },
      },
      events: [],
    });
    const out = await shareCard(h.ctx, { specimenId: "sp-1", kind: "record" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.hasCoordinates).toBe(false);
    const raw = JSON.stringify(await stored(h.ctx, out.value.cardRef));
    expect(raw).not.toMatch(/coordin|latitude|longitude|"lat"|"lon"/);
  });

  it("an unknown specimen is not_found", async () => {
    const h = harness(confirmed);
    const out = await shareCard(h.ctx, { specimenId: "sp-missing", kind: "record" });
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.not_found");
  });
});
