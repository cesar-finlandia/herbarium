// The public account-deletion page (Google Play requires a URL without sign-in that says how to delete the account and what happens to the data).
// The text is the document that `android compliance` writes (design_documents/android_listing/account-deletion.md): the page shows that document and nothing else.
// The component is built with createElement, not JSX, so this file stays a plain .ts file of the client-safe barrel.
import * as React from "react";

export interface DeletionBlock {
  kind: "ordered" | "unordered" | "text";
  items: string[];
}

export interface DeletionSection {
  heading: string;
  blocks: DeletionBlock[];
}

export interface AccountDeletionContent {
  title: string;
  sections: DeletionSection[];
}

/**
 * Reads the Markdown of the document: one "# " title, then "## " sections made of numbered lines, "- " lines and plain lines.
 * Throws RangeError when the title is missing, when there are fewer than two sections or when a section is empty, so a page is never published with holes.
 */
export function parseAccountDeletionDoc(markdown: string): AccountDeletionContent {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  let title: string | null = null;
  const sections: DeletionSection[] = [];
  let current: DeletionSection | null = null;
  const add = (kind: DeletionBlock["kind"], item: string): void => {
    if (current === null) throw new RangeError("account-deletion: text before the first section: " + item.slice(0, 30));
    const last = current.blocks[current.blocks.length - 1];
    if (last !== undefined && last.kind === kind) last.items.push(item);
    else current.blocks.push({ kind, items: [item] });
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (line === "") continue;
    if (line.startsWith("# ")) {
      if (title !== null) throw new RangeError("account-deletion: more than one title");
      title = line.slice(2).trim();
    } else if (line.startsWith("## ")) {
      current = { heading: line.slice(3).trim(), blocks: [] };
      sections.push(current);
    } else if (/^\d+\.\s/.test(line)) {
      add("ordered", line.replace(/^\d+\.\s+/, ""));
    } else if (line.startsWith("- ")) {
      add("unordered", line.slice(2).trim());
    } else {
      add("text", line.trim());
    }
  }
  if (title === null || title === "") throw new RangeError("account-deletion: the title is missing");
  if (sections.length < 2) throw new RangeError("account-deletion: at least two sections are needed");
  for (const s of sections) if (s.blocks.length === 0) throw new RangeError("account-deletion: the section " + s.heading + " is empty");
  return { title, sections };
}

type Part = string | { href: string };

/** Splits text into plain pieces and https addresses, so an address becomes a link and a sentence-ending dot or comma stays outside it. */
export function linkify(text: string): Part[] {
  const parts: Part[] = [];
  let rest = text;
  for (;;) {
    const found = /https:\/\/[^\s<>"]+/.exec(rest);
    if (found === null) break;
    const address = found[0].replace(/[.,;:!?)]+$/, "");
    if (found.index > 0) parts.push(rest.slice(0, found.index));
    parts.push({ href: address });
    rest = rest.slice(found.index + address.length);
  }
  if (rest !== "") parts.push(rest);
  return parts;
}

function inline(text: string): React.ReactNode[] {
  return linkify(text).map((part, i) => (typeof part === "string" ? part : React.createElement("a", { key: i, href: part.href }, part.href)));
}

export interface AccountDeletionPageProps {
  content: AccountDeletionContent;
  /** The language of the text, for example "en". */
  lang?: string;
  /** The host layout already provides the main landmark: draw a plain container so the page keeps exactly one. */
  insideMain?: boolean;
}

/** The page body: one main landmark (unless the host provides it), the title as the heading, one heading per section. It needs no script and no sign-in. */
export function AccountDeletionPage(props: AccountDeletionPageProps): React.JSX.Element {
  const { content, lang, insideMain } = props;
  const h = React.createElement;
  return h(
    insideMain === true ? "div" : "main",
    { className: "ps-deletion", lang, "data-page": "account-deletion" },
    h("h1", null, content.title),
    ...content.sections.map((section) =>
      h(
        "section",
        { key: section.heading },
        h("h2", null, section.heading),
        ...section.blocks.map((block, i) => {
          if (block.kind === "text") return h("div", { key: i }, ...block.items.map((t, j) => h("p", { key: j }, ...inline(t))));
          return h(block.kind === "ordered" ? "ol" : "ul", { key: i }, ...block.items.map((t, j) => h("li", { key: j }, ...inline(t))));
        }),
      ),
    ),
  );
}
