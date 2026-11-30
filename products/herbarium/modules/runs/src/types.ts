import type { z } from "zod";
import type { contract } from "../contract/index.js";

type Operations = typeof contract.operations;
export type In<K extends keyof Operations> = z.infer<Operations[K]["input"]>;
export type Out<K extends keyof Operations> = z.infer<Operations[K]["output"]>;
