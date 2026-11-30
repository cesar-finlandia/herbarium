// Inline rich text for help copy: **bold**, `code`, line break, link.
// Binds design_documents/pipeline/specs/help-content.spec.md section 2.
// Parses the four markups onto text runs inside its own popover; everything
// else renders as plain text (never raw HTML, never target=_blank).
import type { JSX, ReactNode } from "react";

const LINK_RE = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/;
const CODE_RE = /`([^`\n]+)`/;
const BOLD_RE = /\*\*([^*]+)\*\*/;

function renderRun(text: string, keyPrefix: string): ReactNode[] {
  const out: ReactNode[] = [];
  let rest = text;
  let index = 0;
  while (rest) {
    const link = LINK_RE.exec(rest);
    const code = CODE_RE.exec(rest);
    const bold = BOLD_RE.exec(rest);
    const candidates = [
      link ? { match: link, kind: "link" as const } : null,
      code ? { match: code, kind: "code" as const } : null,
      bold ? { match: bold, kind: "bold" as const } : null,
    ].filter((c) => c !== null);
    if (candidates.length === 0) {
      out.push(rest);
      break;
    }
    candidates.sort((a, b) => (a!.match.index ?? 0) - (b!.match.index ?? 0));
    const first = candidates[0]!;
    const at = first.match.index ?? 0;
    if (at > 0) out.push(rest.slice(0, at));
    const key = `${keyPrefix}-${index++}`;
    if (first.kind === "link") {
      out.push(
        <a key={key} href={first.match[2]}>
          {renderRun(first.match[1]!, `${key}-label`)}
        </a>,
      );
    } else if (first.kind === "code") {
      out.push(<code key={key}>{first.match[1]}</code>);
    } else {
      out.push(<strong key={key}>{first.match[1]}</strong>);
    }
    rest = rest.slice(at + first.match[0]!.length);
  }
  return out;
}

export function HelpRich({ text }: { text: string }): JSX.Element {
  const lines = text.split("\n");
  return (
    <>
      {lines.map((line, index) => (
        <span key={index}>
          {index > 0 && <br />}
          {renderRun(line, `run-${index}`)}
        </span>
      ))}
    </>
  );
}
