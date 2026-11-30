// Server-only half of the shell: managed-block hashing and the app starter (node:crypto, node:fs, node:path).
export { wrapManaged } from "./managed.js";
export { writeStarter } from "./starter.js";
export type { StarterOptions, StarterResult } from "./starter.js";
