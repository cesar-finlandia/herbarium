import { describe, expect, it } from "vitest";
import { err, makeError, ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import { publishRecord } from "../src/op-publish-record.js";
import { withdrawShared } from "../src/op-withdraw-shared.js";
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

function makeInput(opId: string, recordKey: string, dayLogKey: string): In<"publish_record"> {
  return {
    opId,
    dayLog: { key: dayLogKey, label: { name: "Walk" }, day: DAY },
    record: {
      key: recordKey,
      status: {
        identity: { name: "Oak", rank: "species" },
        flags: { state: "confirmed", lane: "in_cloud", sensitive: false },
      },
    },
    traits: [{ trait: "leaf", value: "oval" }],
    photos: [{ organ: "leaf", size: { width: 2, height: 3 }, data: toData(JPEG) }],
  };
}

function fakeFiles(failure?: string) {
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
    get: async (artifactId: string) => ok(bodies.get(artifactId) ?? new Uint8Array()),
    signedUrl: async (artifactId: string) => ok(`https://test.invalid/${artifactId}`),
    list: async () => ok([]),
    remove:
      failure === undefined
        ? async (artifactId: string) => ok({ removed: bodies.delete(artifactId) })
        : async () =>
            err(
              makeError({
                class: "internal",
                code: "files.broken",
                userMessage: "The store is broken.",
                operatorDetail: failure,
                retryable: false,
              }),
            ),
  };
  return { port, bodies };
}

function withFiles(ctx: ModuleContext, port: unknown): ModuleContext {
  return { ...ctx, files: port as unknown as ModuleContext["files"] } as ModuleContext;
}

async function published(ctx: ModuleContext, opId: string, recordKey: string, dayLogKey: string) {
  const result = await publishRecord(ctx, makeInput(opId, recordKey, dayLogKey));
  if (result.status !== "ok") throw new Error("expected a publish");
}

async function sharedKeys(ctx: ModuleContext): Promise<string[]> {
  const found = await ctx.db.select("shared_record", {});
  if (found.status !== "ok") throw new Error("expected a select");
  return found.value.map((row) => String(row["record_key"])).sort();
}

describe("withdrawShared", () => {
  it("one day-log is withdrawn with its photographs", async () => {
    const { port, bodies } = fakeFiles();
    const ctx = withFiles(ownerCtx(), port);
    await published(ctx, "op-1", "r-1", "d-1");
    await published(ctx, "op-2", "r-2", "d-2");
    const result = await withdrawShared(ctx, { opId: "op-3", dayLogKey: "d-1" });
    expect(result).toEqual({ status: "ok", value: { removed: 1 } });
    expect(await sharedKeys(ctx)).toEqual(["r-2"]);
    expect(bodies.size).toBe(1);
  });

  it("no key withdraws everything", async () => {
    const { port, bodies } = fakeFiles();
    const ctx = withFiles(ownerCtx(), port);
    await published(ctx, "op-1", "r-1", "d-1");
    await published(ctx, "op-2", "r-2", "d-2");
    const result = await withdrawShared(ctx, { opId: "op-3" });
    expect(result).toEqual({ status: "ok", value: { removed: 2 } });
    expect(await sharedKeys(ctx)).toEqual([]);
    expect(bodies.size).toBe(0);
  });

  it("a photograph that cannot be removed keeps the copy and answers store_unavailable", async () => {
    const ctx = withFiles(ownerCtx(), fakeFiles("files.broken").port);
    await published(ctx, "op-1", "r-1", "d-1");
    const result = await withdrawShared(ctx, { opId: "op-2", dayLogKey: "d-1" });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("circle.store_unavailable");
    expect(await sharedKeys(ctx)).toEqual(["r-1"]);
  });

  it("a caller who is not the owner is refused", async () => {
    const ctx = withPrincipal(moduleContext("circle"), "p-bo", { role: "member" });
    const result = await withdrawShared(ctx, { opId: "op-1", dayLogKey: "d-1" });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("circle.rejected");
  });
});
