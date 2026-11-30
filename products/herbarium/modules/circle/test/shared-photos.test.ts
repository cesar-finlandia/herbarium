import { describe, expect, it } from "vitest";
import { err, makeError, ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import { decodePhoto, dropPhotos, loadPhotos, storePhotos } from "../src/shared-photos.js";
import { moduleContext } from "./support/context.js";

const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10];

function toData(bytes: number[] | Uint8Array): string {
  const raw = bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes);
  let text = "";
  for (let at = 0; at < raw.length; at += 8192) {
    text += String.fromCharCode(...raw.subarray(at, at + 8192));
  }
  return btoa(text);
}

function photo(data: string, organ: "leaf" | "flower" = "leaf") {
  return { organ, size: { width: 2, height: 3 }, data };
}

function notFound() {
  return err(
    makeError({
      class: "not_found",
      code: "files.missing",
      userMessage: "The file is missing.",
      operatorDetail: "files.missing",
      retryable: false,
    }),
  );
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
    get: async (artifactId: string) => {
      const body = bodies.get(artifactId);
      return body === undefined ? notFound() : ok(body);
    },
    signedUrl: async (artifactId: string) => ok(`https://test.invalid/${artifactId}`),
    list: async () => ok([]),
    remove:
      failure === undefined
        ? async (artifactId: string) => (bodies.delete(artifactId) ? ok({ removed: true }) : notFound())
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

describe("sharedPhotos", () => {
  it("a JPEG is decoded and anything else is not", () => {
    expect(decodePhoto(toData(JPEG))).toEqual(Uint8Array.from(JPEG));
    expect(decodePhoto(toData([0x68, 0x65, 0x6c, 0x6c, 0x6f]))).toBeNull();
    expect(decodePhoto("!!!")).toBeNull();
    expect(decodePhoto("")).toBeNull();
  });

  it("a photograph over 409600 bytes is refused", () => {
    const big = new Uint8Array(409601);
    big[0] = 0xff;
    big[1] = 0xd8;
    big[2] = 0xff;
    expect(decodePhoto(toData(big))).toBeNull();
    const edge = new Uint8Array(409600);
    edge[0] = 0xff;
    edge[1] = 0xd8;
    edge[2] = 0xff;
    expect(decodePhoto(toData(edge))).not.toBeNull();
  });

  it("stored photographs are read back byte for byte with their credit", async () => {
    const ctx = withFiles(moduleContext("circle"), fakeFiles().port);
    const first = toData([...JPEG, 0x01]);
    const second = toData([...JPEG, 0x02]);
    const stored = await storePhotos(ctx, "shared/r-1/1", [photo(first), photo(second, "flower")], {
      licence: "CC-BY",
      attribution: "Ada",
    });
    if (stored.status !== "ok") throw new Error("expected stored photos");
    const loaded = await loadPhotos(ctx, JSON.stringify(stored.value));
    expect(loaded).toEqual({
      status: "ok",
      value: [
        {
          image: { organ: "leaf", size: { width: 2, height: 3 }, data: first },
          credit: { licence: "CC-BY", attribution: "Ada" },
        },
        {
          image: { organ: "flower", size: { width: 2, height: 3 }, data: second },
          credit: { licence: "CC-BY", attribution: "Ada" },
        },
      ],
    });
  });

  it("removing deletes every stored photograph", async () => {
    const { port, bodies } = fakeFiles();
    const ctx = withFiles(moduleContext("circle"), port);
    const stored = await storePhotos(ctx, "shared/r-1/1", [photo(toData(JPEG)), photo(toData(JPEG))], {
      licence: "CC-BY",
      attribution: "Ada",
    });
    if (stored.status !== "ok") throw new Error("expected stored photos");
    expect(bodies.size).toBe(2);
    const dropped = await dropPhotos(ctx, JSON.stringify(stored.value));
    expect(dropped.status).toBe("ok");
    expect(bodies.size).toBe(0);
    const loaded = await loadPhotos(ctx, JSON.stringify(stored.value));
    expect(loaded.status).toBe("error");
  });

  it("a store that cannot remove answers circle.store_unavailable", async () => {
    const broken = withFiles(moduleContext("circle"), fakeFiles("files.broken").port);
    const stored = await storePhotos(broken, "shared/r-1/1", [photo(toData(JPEG))], {
      licence: "CC-BY",
      attribution: "Ada",
    });
    if (stored.status !== "ok") throw new Error("expected stored photos");
    const failed = await dropPhotos(broken, JSON.stringify(stored.value));
    expect(failed.status).toBe("error");
    if (failed.status === "error") {
      expect(failed.error.code).toBe("circle.store_unavailable");
      expect(failed.error.class).toBe("upstream_unavailable");
    }
    const plain = moduleContext("circle");
    const kept = await storePhotos(plain, "shared/r-1/1", [photo(toData(JPEG))], {
      licence: "CC-BY",
      attribution: "Ada",
    });
    if (kept.status !== "ok") throw new Error("expected stored photos");
    const missing = await dropPhotos(plain, JSON.stringify(kept.value));
    expect(missing.status).toBe("error");
    if (missing.status === "error") expect(missing.error.code).toBe("circle.store_unavailable");
  });
});
