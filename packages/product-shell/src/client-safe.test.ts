import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";

// The barrel is imported by "use client" components; Next.js cannot bundle node: modules into them.
describe("product shell barrel", () => {
  it("re-exports only files that import no node: module", () => {
    const dir = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
    const index = readFileSync(path.join(dir, "index.ts"), "utf8");
    const files = [...index.matchAll(/from "\.\/([A-Za-z]+)\.js"/g)].map((m) => m[1] as string);
    expect(files.length).toBeGreaterThan(3);
    expect(files).not.toContain("managed");
    expect(files).not.toContain("starter");
    for (const f of files) {
      const source = readFileSync(path.join(dir, f + (["ShellHeader", "LoginScreen", "SignupScreen", "RecoveryScreens", "RequireSession"].includes(f) ? ".tsx" : ".ts")), "utf8");
      expect(source, f).not.toMatch(/from "node:/);
    }
  });
});
