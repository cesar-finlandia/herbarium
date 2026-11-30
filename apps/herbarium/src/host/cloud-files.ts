// apps/herbarium/src/host/cloud-files.ts — the files router (DP-CLOUD-SYNC §5).
//
// The module scope puts the module id in front of every files key: what `records`
// writes as `sync/<syncKey>/<revision>.json` reaches the host as
// `records/sync/<syncKey>/<revision>.json`. A key or prefix that starts with
// `records/sync/` belongs to the cloud: the leading `records/` is stripped before
// calling the store adapter, which keeps its own `sync/` keys, and `records/` is
// put back in front of every key the adapter answers (`put` and `list`). No other
// module's key goes to the cloud, and a bare `sync/` key is a device key.
// `list("records/")` answers the device's list followed by the cloud's `sync/`
// list; when the cloud part fails it answers the device list alone, so reading
// device files never needs the cloud. `get` and `remove` go to the cloud when the
// artifact id starts with `users/`; everything else, `signedUrl` included, goes to
// the device port unchanged.
import { degraded, ok } from "@fp/kernel";
import type { FilesPort } from "@fp/contract";
import type { ArtifactReference } from "@fp/contract";

const MODULE_PREFIX = "records/";
const SYNC_PREFIX = "records/sync/";

function withModulePrefix(key: string): string {
  return `${MODULE_PREFIX}${key}`;
}

function withModuleKeys(refs: ArtifactReference[]): ArtifactReference[] {
  return refs.map((ref) => ({ ...ref, key: withModulePrefix(ref.key) }));
}

export function withCloudFiles(
  device: FilesPort,
  cloud: Required<Pick<FilesPort, "put" | "get" | "list" | "remove">>,
): FilesPort {
  return {
    ...device,
    async put(key, body, meta) {
      if (!key.startsWith(SYNC_PREFIX)) return device.put(key, body, meta);
      const answer = await cloud.put(key.slice(MODULE_PREFIX.length), body, meta);
      if (answer.status === "ok") return ok({ ...answer.value, key: withModulePrefix(answer.value.key) });
      if (answer.status === "degraded") {
        return degraded({ ...answer.value, key: withModulePrefix(answer.value.key) }, answer.degraded);
      }
      return answer;
    },
    async get(artifactId) {
      if (artifactId.startsWith("users/")) return cloud.get(artifactId);
      return device.get(artifactId);
    },
    async signedUrl(artifactId, ttlSeconds) {
      return device.signedUrl(artifactId, ttlSeconds);
    },
    async list(prefix) {
      if (prefix === MODULE_PREFIX) {
        const own = await device.list(prefix);
        const remote = await cloud.list("sync/");
        if (remote.status !== "ok" && remote.status !== "degraded") return own;
        const extra = withModuleKeys(remote.value);
        if (own.status !== "ok" && own.status !== "degraded") {
          return degraded(extra, {
            reason: "withCloudFiles: the device list failed; the records list holds cloud sync documents only",
            fallbackSource: "partial",
            partial: true,
          });
        }
        const value = [...own.value, ...extra];
        if (own.status === "degraded" || remote.status === "degraded") {
          return degraded(value, {
            reason: "withCloudFiles: a partial file list",
            fallbackSource: "partial",
            partial: true,
          });
        }
        return ok(value);
      }
      if (prefix.startsWith(SYNC_PREFIX)) {
        const answer = await cloud.list(prefix.slice(MODULE_PREFIX.length));
        if (answer.status === "ok") return ok(withModuleKeys(answer.value));
        if (answer.status === "degraded") return degraded(withModuleKeys(answer.value), answer.degraded);
        return answer;
      }
      return device.list(prefix);
    },
    async remove(artifactId) {
      if (artifactId.startsWith("users/")) return cloud.remove(artifactId);
      if (device.remove === undefined) return cloud.remove(artifactId);
      return device.remove(artifactId);
    },
  };
}
