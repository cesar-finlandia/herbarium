// The managed header: the same algorithm as apps/website-studio/src/server/managed.ts.
// Binds DP-WEB-SHELL section 3 (managed).
import { createHash } from "node:crypto";

/** Header line + body: the hash covers the body after the first newline, CRLF turned into LF. */
export function wrapManaged(body: string): string {
  const normalised = body.replaceAll("\r\n", "\n");
  const hex = createHash("sha256").update(normalised, "utf8").digest("hex");
  return `// @studio-managed v1 sha256:${hex}\n${body}`;
}
