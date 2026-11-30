import { describe, expect, it } from "vitest";
import { err, makeError, ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import { publishRecord } from "../src/op-publish-record.js";
import type { In } from "../src/types.js";
import { moduleContext, withPrincipal } from "./support/context.js";

const DAY = "2026-11-24T09:00:00.000Z";
const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10];

function toData(bytes: number[]): string {
  return btoa(String.fromCharCode(...bytes));
}

function ownerCtx(): ModuleContext {
  return withPrincipal(moduleContext("circle"), "p-owner", {
    name: "Owner",
    email: "owner@example.com",
    role: "owner",
  });
}

function makeInput(opId: string, overrides?: Partial<In<"publish_record">>): In<"publish_record"> {
  return {
    opId,
    dayLog: { key: "d-1", label: { name: "Walk" }, day: DAY },
    record: {
      key: "r-1",
      status: {
        identity: { name: "Oak", rank: "species" },
        flags: { state: "confirmed", lane: "in_cloud", sensitive: false },
      },
    },
    traits: [{ trait: "leaf", value: "oval" }],
    photos: [{ organ: "leaf", size: { width: 2, height: 3 }, data: toData(JPEG) }],
    ...overrides,
  };
}

function fakeFiles() {
  const bodies = new Map<string, Uint8Array>();
  let next = 1;
  const port = {
    put: async (key: string, body: Uint8Array) => {
      const artifactId = `art-${String(next++)}`;
      bodies.set(artifactId, body);
      return ok({
        artifactId,
        tenantId: "t-test",
        productId: "herbarium",
        key,
        contentType: "image/jpeg",
        sizeBytes: body.length,
        checksumSha256: "sha256",
        retentionClass: "until_deletion",
        maxSignedTtlSeconds: 3600,
      });
    },
    get: async (artifactId: string) => {
      const body = bodies.get(artifactId);
      return body === undefined
        ? err(
            makeError({
              class: "not_found",
              code: "files.missing",
              userMessage: "The file is missing.",
              operatorDetail: "files.missing",
              retryable: false,
            }),
          )
        : ok(body);
    },
    signedUrl: async (artifactId: string) => ok(`https://test.invalid/${artifactId}`),
    list: async () => ok([]),
    remove: async (artifactId: string) => ok({ removed: bodies.delete(artifactId) }),
  };
  return { port, bodies };
}

function withFiles(ctx: ModuleContext, port: unknown): ModuleContext {
  return { ...ctx, files: port as unknown as ModuleContext["files"] } as ModuleContext;
}

async function rows(ctx: ModuleContext, entity: string, where: Record<string, unknown>) {
  const found = await ctx.db.select(entity, where);
  if (found.status !== "ok") throw new Error("expected a select");
  return found.value;
}

describe("publishRecord", () => {
  it("a first publish stores revision 1 and the owner row", async () => {
    const { port } = fakeFiles();
    const ctx = withFiles(ownerCtx(), port);
    const result = await publishRecord(ctx, { ...makeInput("op-1"), licence: "CC-BY" });
    expect(result).toEqual({ status: "ok", value: { revision: 1, photos: 1 } });
    expect(await rows(ctx, "shared_record", { record_key: "r-1" })).toMatchObject([
      expect.objectContaining({
        day_log_key: "d-1",
        revision: 1,
        name: "Oak",
        licence: "CC-BY",
        owner_name: "Owner",
      }),
    ]);
    expect(await rows(ctx, "circle_member", { day_log_id: "d-1", role: "owner" })).toMatchObject([
      expect.objectContaining({ principal_id: "p-owner", email: "owner@example.com" }),
    ]);
  });

  it("a second publish replaces the copy and its photographs", async () => {
    const { port, bodies } = fakeFiles();
    const ctx = withFiles(ownerCtx(), port);
    const first = await publishRecord(ctx, makeInput("op-1"));
    const second = await publishRecord(ctx, {
      ...makeInput("op-2"),
      photos: [{ organ: "flower", size: { width: 4, height: 5 }, data: toData([...JPEG, 0x09]) }],
    });
    if (first.status !== "ok" || second.status !== "ok") throw new Error("expected publishes");
    expect(second.value).toEqual({ revision: 2, photos: 1 });
    expect(bodies.size).toBe(1);
    expect(await rows(ctx, "shared_record", {})).toHaveLength(1);
    expect((await rows(ctx, "shared_record", { record_key: "r-1" }))[0]?.["revision"]).toBe(2);
  });

  it("the same operation id stores nothing more", async () => {
    const { port, bodies } = fakeFiles();
    const ctx = withFiles(ownerCtx(), port);
    const first = await publishRecord(ctx, makeInput("op-1"));
    const second = await publishRecord(ctx, {
      ...makeInput("op-1"),
      photos: [{ organ: "flower", size: { width: 4, height: 5 }, data: toData([...JPEG, 0x09]) }],
    });
    if (first.status !== "ok" || second.status !== "ok") throw new Error("expected publishes");
    expect(second.value).toEqual(first.value);
    expect(await rows(ctx, "shared_record", {})).toHaveLength(1);
    expect(bodies.size).toBe(1);
  });

  it("a sensitive record is stored without photographs", async () => {
    const { port, bodies } = fakeFiles();
    const ctx = withFiles(ownerCtx(), port);
    const input = makeInput("op-1");
    const sensitive = {
      ...input,
      record: {
        ...input.record,
        status: {
          ...input.record.status,
          identity: {},
          flags: { state: "confirmed" as const, sensitive: true },
        },
      },
    };
    const result = await publishRecord(ctx, sensitive);
    expect(result).toEqual({ status: "ok", value: { revision: 1, photos: 0 } });
    expect((await rows(ctx, "shared_record", { record_key: "r-1" }))[0]).toMatchObject({
      sensitive: true,
      photos_json: "[]",
      name: "",
    });
    expect(bodies.size).toBe(0);
  });

  it("no licence keeps the earlier one and the first default is all rights reserved", async () => {
    const ctx = ownerCtx();
    const noLicence = { ...makeInput("op-1"), photos: [] };
    delete noLicence.licence;
    const first = await publishRecord(ctx, noLicence);
    if (first.status !== "ok") throw new Error("expected a publish");
    expect((await rows(ctx, "shared_record", { record_key: "r-1" }))[0]?.["licence"]).toBe(
      "All rights reserved",
    );
    const second = await publishRecord(ctx, { ...makeInput("op-2"), photos: [], licence: "CC-BY" });
    if (second.status !== "ok") throw new Error("expected a publish");
    expect((await rows(ctx, "shared_record", { record_key: "r-1" }))[0]?.["licence"]).toBe("CC-BY");
    const thirdInput = { ...makeInput("op-3"), photos: [] };
    delete thirdInput.licence;
    const third = await publishRecord(ctx, thirdInput);
    if (third.status !== "ok") throw new Error("expected a publish");
    expect((await rows(ctx, "shared_record", { record_key: "r-1" }))[0]?.["licence"]).toBe("CC-BY");
  });

  it("a caller who is not the owner is refused", async () => {
    const ctx = withPrincipal(moduleContext("circle"), "p-bo", { role: "member" });
    const result = await publishRecord(ctx, { ...makeInput("op-1"), photos: [] });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("circle.rejected");
    expect(await rows(ctx, "shared_record", {})).toHaveLength(0);
  });

  it("a photograph that is not a JPEG refuses the whole publish", async () => {
    const ctx = ownerCtx();
    const input = {
      ...makeInput("op-1"),
      photos: [{ organ: "leaf" as const, size: { width: 2, height: 3 }, data: toData([0x68, 0x69]) }],
    };
    const result = await publishRecord(ctx, input);
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("circle.rejected");
    expect(await rows(ctx, "shared_record", {})).toHaveLength(0);
  });

  it("reads the owner row with the server column day_log_id (E2E-43 F-43-65)", async () => {
    // Regression for the E2E share failure: the server circle_member table
    // carries day_log_id, so selecting it by day_log_key throws
    // `circle.db: select circle_member failed` there. The strict double below
    // mimics the SQL layer, which rejects unknown columns (the plain
    // in-memory double matches nothing and hid the defect).
    const ctx = ownerCtx();
    const inner = ctx.db;
    const strictDb = {
      ...inner,
      select: (async (entity: string, where: Record<string, unknown>, opts?: never) => {
        if (entity === "circle_member" && "day_log_key" in where) {
          return err(
            makeError({
              class: "upstream_unavailable",
              code: "db.unknown_column",
              userMessage: 'column "day_log_key" does not exist',
              operatorDetail: "db.unknown_column",
              retryable: false,
            }),
          );
        }
        return (inner.select as (entity: string, where: Record<string, unknown>, opts?: never) => unknown)(entity, where, opts);
      }) as typeof inner.select,
    };
    const strict = { ...ctx, db: strictDb } as ModuleContext;
    const { port } = fakeFiles();
    const result = await publishRecord(withFiles(strict, port), makeInput("op-9"));
    expect(result).toEqual({ status: "ok", value: { revision: 1, photos: 1 } });
  });
});
