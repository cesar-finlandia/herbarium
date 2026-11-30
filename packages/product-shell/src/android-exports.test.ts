import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";
import * as barrel from "./index.js";

const DIR = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));

describe("product shell Android routes", () => {
  it("the barrel exports the two routes' functions and the page, beside the existing names", () => {
    for (const name of ["parseFingerprints", "serveAssetLinks", "parseAccountDeletionDoc", "AccountDeletionPage", "linkify"]) {
      expect(typeof (barrel as Record<string, unknown>)[name], name).toBe("function");
    }
    for (const name of ["httpAuth", "ShellHeader", "LoginScreen", "SignupScreen", "RequireSession", "ConfirmEmailScreen"]) {
      expect(typeof (barrel as Record<string, unknown>)[name], name).toBe("function");
    }
  });

  it("the new files import no node: module and no file of another package but react", () => {
    for (const file of ["assetlinks.ts", "deletion.ts"]) {
      const text = readFileSync(path.join(DIR, file), "utf8");
      expect(text, file).not.toMatch(/from "node:/);
      const specifiers = Array.from(text.matchAll(/from "([^"]+)"/g)).map((m) => m[1] as string);
      expect(specifiers.every((s) => s === "react" || s.startsWith("./")), file).toBe(true);
    }
  });
});
