import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export interface RecordScenarioInput {
  root?: string;
  slug: string;
  scenario: string;
  edges: [string, string][];
  capabilities: string[];
  failurePath: boolean;
  passed: boolean;
}

function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => sortKeysDeep(item));
  if (value !== null && typeof value === "object") {
    const source = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(source).sort()) sorted[key] = sortKeysDeep(source[key]);
    return sorted;
  }
  return value;
}

export function recordScenario(input: RecordScenarioInput): string {
  const root = input.root ?? process.cwd();
  const file = join(root, ".forge", "modular", input.slug, "e2e", `${input.scenario}.json`);
  mkdirSync(dirname(file), { recursive: true });
  const record = {
    schema: 1,
    scenario: input.scenario,
    edges: input.edges,
    capabilities: input.capabilities,
    failurePath: input.failurePath,
    passed: input.passed,
  };
  const temp = `${file}.tmp`;
  writeFileSync(temp, JSON.stringify(sortKeysDeep(record), null, 2) + "\n", "utf8");
  renameSync(temp, file);
  return file;
}
