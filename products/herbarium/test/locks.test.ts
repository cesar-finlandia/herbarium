// covers: CORE-19
// products/herbarium/test/locks.test.ts: lock verification in the test suite (DP-FOUNDATION).
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

function canonicalize(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(",")}]`;
  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, member]) => member !== undefined)
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
    return `{${entries.map(([key, member]) => `${JSON.stringify(key)}:${canonicalize(member)}`).join(",")}}`;
  }
  return JSON.stringify(value) as string;
}

describe("locks", () => {
  it("mod lock verify reports lock: OK for every contract", () => {
    const out = execFileSync(process.execPath, ["tooling/modular/bin/mod.mjs", "lock", "verify", "herbarium", "--require-all"], { encoding: "utf8", cwd: repoRoot });
    expect(out).toContain("lock: OK");
  });

  it("the topology hash equals the hash in architecture.lock.json", () => {
    const lock = JSON.parse(readFileSync(join(repoRoot, "products", "herbarium", "architecture.lock.json"), "utf8")) as { topologyHash: string };
    const topology = JSON.parse(readFileSync(join(repoRoot, "products", "herbarium", "topology.json"), "utf8")) as unknown;
    expect(createHash("sha256").update(canonicalize(topology), "utf8").digest("hex")).toBe(lock.topologyHash);
  });
});
