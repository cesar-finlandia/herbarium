import * as React from "react";
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { AccountDeletionPage, parseAccountDeletionDoc } from "./deletion.js";

const DOC = [
  "# Delete your Field Notes account",
  "",
  "## In the app",
  "1. Open Settings, then Account.",
  "2. Choose Delete account.",
  "",
  "## On the web, without the app",
  "1. Open https://app.fieldnotes.example/account.",
  "Sign in at https://app.fieldnotes.example/login first.",
  "",
  "## What is kept, and why",
  "Nothing is kept after the deletion.",
  "",
  "Questions: help@fieldnotes.example",
].join("\n");

describe("account deletion page", () => {
  it("draws no main landmark of its own when the host layout provides it, and keeps the rest", () => {
    const { container } = render(<AccountDeletionPage content={parseAccountDeletionDoc(DOC)} lang="en" insideMain />);
    expect(container.querySelectorAll("main")).toHaveLength(0);
    expect(container.querySelector("[data-page=\"account-deletion\"]")).not.toBeNull();
    expect(container.querySelectorAll("h1")).toHaveLength(1);
  });

  it("is one main landmark with the title as its heading and one heading per section", () => {
    const { container } = render(<AccountDeletionPage content={parseAccountDeletionDoc(DOC)} lang="en" />);
    expect(container.querySelectorAll("main")).toHaveLength(1);
    expect(container.querySelector("main")?.getAttribute("lang")).toBe("en");
    expect(container.querySelectorAll("h1")).toHaveLength(1);
    expect(container.querySelector("h1")?.textContent).toBe("Delete your Field Notes account");
    expect(Array.from(container.querySelectorAll("h2")).map((h) => h.textContent)).toEqual(["In the app", "On the web, without the app", "What is kept, and why"]);
  });

  it("shows numbered steps as an ordered list and plain lines as paragraphs", () => {
    const { container } = render(<AccountDeletionPage content={parseAccountDeletionDoc(DOC)} />);
    const lists = container.querySelectorAll("ol");
    expect(lists).toHaveLength(2);
    expect(Array.from(lists[0]?.querySelectorAll("li") ?? []).map((li) => li.textContent)).toEqual(["Open Settings, then Account.", "Choose Delete account."]);
    const paragraphs = Array.from(container.querySelectorAll("p")).map((p) => p.textContent);
    expect(paragraphs).toContain("Nothing is kept after the deletion.");
    expect(paragraphs).toContain("Questions: help@fieldnotes.example");
  });

  it("makes the addresses of the document links and needs no script", () => {
    const { container } = render(<AccountDeletionPage content={parseAccountDeletionDoc(DOC)} />);
    const hrefs = Array.from(container.querySelectorAll("a")).map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual(["https://app.fieldnotes.example/account", "https://app.fieldnotes.example/login"]);
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("main")?.getAttribute("data-page")).toBe("account-deletion");
  });

  it("shows text as text: markup in the document is not interpreted", () => {
    const content = parseAccountDeletionDoc("# T\n## A\n- <b>bold</b> <img src=x onerror=alert(1)>\n## B\n- ok");
    const { container } = render(<AccountDeletionPage content={content} />);
    expect(container.querySelector("b")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("li")?.textContent).toBe("<b>bold</b> <img src=x onerror=alert(1)>");
  });
});
