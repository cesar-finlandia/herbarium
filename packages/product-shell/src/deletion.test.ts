import { describe, it, expect } from "vitest";
import { linkify, parseAccountDeletionDoc } from "./deletion.js";

const DOC = [
  "# Delete your Field Notes account",
  "",
  "## In the app",
  "1. Open Settings, then Account.",
  "2. Choose Delete account and confirm with your password.",
  "",
  "## On the web, without the app",
  "1. Open https://app.fieldnotes.example/account.",
  "2. Choose Delete account and confirm with your password.",
  "Sign in at https://app.fieldnotes.example/login first.",
  "",
  "## What is deleted",
  "- Your notes and tasks",
  "- Your account",
  "",
  "## What is kept, and why",
  "- Invoices: tax law. Kept for 6 years.",
  "",
  "Questions: help@fieldnotes.example",
  "",
].join("\n");

describe("account deletion document", () => {
  it("reads the title and the four sections with their lists and lines in order", () => {
    const content = parseAccountDeletionDoc(DOC);
    expect(content.title).toBe("Delete your Field Notes account");
    expect(content.sections.map((s) => s.heading)).toEqual(["In the app", "On the web, without the app", "What is deleted", "What is kept, and why"]);
    expect(content.sections[0]?.blocks).toEqual([{ kind: "ordered", items: ["Open Settings, then Account.", "Choose Delete account and confirm with your password."] }]);
    expect(content.sections[1]?.blocks.map((b) => b.kind)).toEqual(["ordered", "text"]);
    expect(content.sections[1]?.blocks[1]).toEqual({ kind: "text", items: ["Sign in at https://app.fieldnotes.example/login first."] });
    expect(content.sections[2]?.blocks).toEqual([{ kind: "unordered", items: ["Your notes and tasks", "Your account"] }]);
    expect(content.sections[3]?.blocks.map((b) => b.kind)).toEqual(["unordered", "text"]);
    expect(content.sections[3]?.blocks[1]?.items).toEqual(["Questions: help@fieldnotes.example"]);
  });

  it("reads the variant where nothing is kept, and a file with Windows line endings", () => {
    const none = DOC.replace("- Invoices: tax law. Kept for 6 years.", "Nothing is kept after the deletion.");
    expect(parseAccountDeletionDoc(none).sections[3]?.blocks[0]).toEqual({ kind: "text", items: ["Nothing is kept after the deletion.", "Questions: help@fieldnotes.example"] });
    expect(parseAccountDeletionDoc(DOC.replace(/\n/g, "\r\n")).title).toBe("Delete your Field Notes account");
  });

  it("refuses a document with a missing title, text before a section, a second title, a single section or an empty section", () => {
    expect(() => parseAccountDeletionDoc("## A\n1. x\n## B\n- y")).toThrow("the title is missing");
    expect(() => parseAccountDeletionDoc("# T\nloose text\n## A\n- x")).toThrow("text before the first section");
    expect(() => parseAccountDeletionDoc("# T\n## A\n- x\n# U\n## B\n- y")).toThrow("more than one title");
    expect(() => parseAccountDeletionDoc("# T\n## A\n- x")).toThrow("at least two sections");
    expect(() => parseAccountDeletionDoc("# T\n## A\n- x\n## B\n")).toThrow("the section B is empty");
  });

  it("turns https addresses into links and keeps the closing dot outside", () => {
    expect(linkify("Open https://a.example/account.")).toEqual(["Open ", { href: "https://a.example/account" }, "."]);
    expect(linkify("No address here")).toEqual(["No address here"]);
    expect(linkify("https://a.example/x, then https://b.example/y")).toEqual([{ href: "https://a.example/x" }, ", then ", { href: "https://b.example/y" }]);
    expect(linkify("http://plain.example")).toEqual(["http://plain.example"]);
  });
});
