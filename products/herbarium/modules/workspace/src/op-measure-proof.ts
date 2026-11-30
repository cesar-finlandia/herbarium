import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { isErr } from "@fp/kernel";
import { contract as runsContract } from "../../runs/contract/index.js";
import { mapDownstream } from "./common.js";
import type { In, Out } from "./types.js";

export async function measureProof(
  ctx: ModuleContext,
  input: In<"measure_proof">,
): Promise<Result<Out<"measure_proof">>> {
  const report = await ctx.client(runsContract).proof_report({ scenarioIds: input.scenarioIds });
  if (isErr(report)) return mapDownstream(report);
  return report;
}
