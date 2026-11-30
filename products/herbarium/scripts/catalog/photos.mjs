// The address of a catalog photograph: a 500 px thumbnail on upload.wikimedia.org, which a browser script may fetch from any page.
// (A Special:FilePath address redirects without the headers a script needs.)
import { createHash } from "node:crypto";

// The Commons file name of a stored photograph: the builder keeps it as commonsFile, older entries only have the source page.
export function commonsName(photo) {
  if (typeof photo.commonsFile === "string" && photo.commonsFile !== "") return photo.commonsFile.replace(/^File:/i, "");
  const match = /\/wiki\/File:(.+)$/i.exec(photo.sourcePage ?? "");
  if (match === null) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return null;
  }
}

export function photoAddress(photo) {
  const name = commonsName(photo);
  if (name === null) return null;
  const file = name.replace(/ /g, "_");
  const hash = createHash("md5").update(file).digest("hex");
  const encoded = encodeURIComponent(file).replace(/'/g, "%27").replace(/\(/g, "%28").replace(/\)/g, "%29");
  return `https://upload.wikimedia.org/wikipedia/commons/thumb/${hash[0]}/${hash.slice(0, 2)}/${encoded}/500px-${encoded}`;
}
