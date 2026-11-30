// Files router of herbarium: records sync keys reach the cloud port, everything else stays
// on the device port. Run from the repository root:
// pnpm product verify vitest apps/herbarium/test/host/cloud-files.test.ts apps/herbarium/test/host/browser-host.test.ts --expect 11
import { describe, expect, it } from "vitest";
import { err, makeError, ok } from "@fp/kernel";
import type { ArtifactId } from "@fp/kernel";
import type { FilesPort } from "@fp/contract";
import { withCloudFiles } from "../../src/host/cloud-files.js";

const META = { contentType: "application/json", retentionClass: "standard_1y" as const };

function reference(key: string, artifactId: string): {
  artifactId: ArtifactId;
  tenantId: "device";
  productId: "herbarium";
  key: string;
  contentType: string;
  sizeBytes: number;
  checksumSha256: string;
  retentionClass: "standard_1y";
  maxSignedTtlSeconds: number;
} {
  return {
    artifactId: artifactId as ArtifactId,
    tenantId: "device",
    productId: "herbarium",
    key,
    contentType: META.contentType,
    sizeBytes: 0,
    checksumSha256: "",
    retentionClass: META.retentionClass,
    maxSignedTtlSeconds: 0,
  };
}

function recordingDevice(): FilesPort & {
  puts: string[];
  lists: string[];
  gets: string[];
  removes: string[];
  urls: string[];
} {
  const calls = { puts: [] as string[], lists: [] as string[], gets: [] as string[], removes: [] as string[], urls: [] as string[] };
  return {
    ...calls,
    put: async (key, _body, _meta) => {
      calls.puts.push(key);
      return ok(reference(key, `device-${key}`));
    },
    get: async (artifactId) => {
      calls.gets.push(artifactId);
      return ok(new Uint8Array([1]));
    },
    signedUrl: async (artifactId, _ttlSeconds) => {
      calls.urls.push(artifactId);
      return ok(`https://device.test/${artifactId}`);
    },
    list: async (prefix) => {
      calls.lists.push(prefix);
      return ok([]);
    },
    remove: async (artifactId) => {
      calls.removes.push(artifactId);
      return ok({ removed: true });
    },
  };
}

function recordingCloud(refs: { key: string; artifactId: string }[] = []): Required<Pick<FilesPort, "put" | "get" | "list" | "remove">> & {
  puts: string[];
  lists: string[];
  gets: string[];
  removes: string[];
} {
  const calls = { puts: [] as string[], lists: [] as string[], gets: [] as string[], removes: [] as string[] };
  return {
    ...calls,
    put: async (key, _body, _meta) => {
      calls.puts.push(key);
      return ok(reference(key, `users/u-1/sync/${key}`));
    },
    list: async (prefix) => {
      calls.lists.push(prefix);
      return ok(refs.map((ref) => reference(ref.key, ref.artifactId)));
    },
    get: async (artifactId) => {
      calls.gets.push(artifactId);
      return ok(new TextEncoder().encode("{}"));
    },
    remove: async (artifactId) => {
      calls.removes.push(artifactId);
      return ok({ removed: true });
    },
  };
}

describe("herbarium files router", () => {
  it("a records sync key is put in the cloud only and answered with its module prefix", async () => {
    const device = recordingDevice();
    const cloud = recordingCloud();
    const files = withCloudFiles(device, cloud);
    const answer = await files.put("records/sync/s-1/3.json", new TextEncoder().encode("{}"), META);
    expect(answer.status).toBe("ok");
    if (answer.status !== "ok") return;
    expect(device.puts).toEqual([]);
    expect(cloud.puts).toEqual(["sync/s-1/3.json"]);
    expect(answer.value.key).toBe("records/sync/s-1/3.json");
  });

  it("another key stays on the device", async () => {
    const device = recordingDevice();
    const cloud = recordingCloud();
    const files = withCloudFiles(device, cloud);
    const photo = await files.put("photos/a.jpg", new Uint8Array([1]), {
      contentType: "image/jpeg",
      retentionClass: "standard_1y",
    });
    expect(photo.status).toBe("ok");
    const bare = await files.put("sync/s-1/3.json", new TextEncoder().encode("{}"), META);
    expect(bare.status).toBe("ok");
    expect(device.puts).toEqual(["photos/a.jpg", "sync/s-1/3.json"]);
    expect(cloud.puts).toEqual([]);
  });

  it("list, get and remove follow the prefix", async () => {
    const device = recordingDevice();
    const cloud = recordingCloud();
    const files = withCloudFiles(device, cloud);
    await files.list("records/sync/");
    await files.list("photos/");
    expect(cloud.lists).toEqual(["sync/"]);
    expect(device.lists).toEqual(["photos/"]);
    await files.get("users/u-1/sync/s-1-3");
    await files.get("device-photos-a" as ArtifactId);
    expect(cloud.gets).toEqual(["users/u-1/sync/s-1-3"]);
    expect(device.gets).toEqual(["device-photos-a"]);
    if (files.remove === undefined) throw new Error("the router keeps remove");
    await files.remove("users/u-1/sync/s-1-3");
    await files.remove("device-photos-a" as ArtifactId);
    expect(cloud.removes).toEqual(["users/u-1/sync/s-1-3"]);
    expect(device.removes).toEqual(["device-photos-a"]);
  });

  it("signedUrl stays on the device", async () => {
    const device = recordingDevice();
    const cloud = recordingCloud();
    const files = withCloudFiles(device, cloud);
    const answer = await files.signedUrl("users/u-1/sync/s-1-3", 60);
    expect(answer).toEqual({ status: "ok", value: "https://device.test/users/u-1/sync/s-1-3" });
    expect(device.urls).toEqual(["users/u-1/sync/s-1-3"]);
  });

  it("the records list holds device files and cloud sync documents", async () => {
    const device = recordingDevice();
    device.list = async (prefix) => {
      device.lists.push(prefix);
      return ok([reference("records/exports/pack.json", "device-records-exports-pack")]);
    };
    const cloud = recordingCloud([{ key: "sync/s-1/3.json", artifactId: "users/u-1/sync/s-1-3" }]);
    const files = withCloudFiles(device, cloud);
    const answer = await files.list("records/");
    expect(answer.status).toBe("ok");
    if (answer.status !== "ok") return;
    expect(cloud.lists).toEqual(["sync/"]);
    expect(device.lists).toEqual(["records/"]);
    expect(answer.value.map((ref) => ref.key)).toEqual([
      "records/exports/pack.json",
      "records/sync/s-1/3.json",
    ]);
  });

  it("a failing cloud list leaves the records list to the device", async () => {
    const device = recordingDevice();
    const cloud = recordingCloud();
    cloud.list = async (prefix) => {
      cloud.lists.push(prefix);
      return err(
        makeError({
          class: "upstream_unavailable",
          code: "store.unavailable",
          userMessage: "The cloud store is not reachable.",
          operatorDetail: "router test: the cloud list fails",
          retryable: true,
        }),
      );
    };
    const files = withCloudFiles(device, cloud);
    const answer = await files.list("records/");
    expect(answer.status).toBe("ok");
    if (answer.status !== "ok") return;
    expect(answer.value).toEqual([]);
    expect(device.lists).toEqual(["records/"]);
  });
});
