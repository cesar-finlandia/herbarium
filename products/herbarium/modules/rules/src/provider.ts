import type { ModuleContext, ProviderFactory, ProviderImpl } from "@fp/contract";
import { admitRank } from "./op-admit-rank.js";
import { check } from "./op-check.js";
import { composePlate } from "./op-compose-plate.js";
import { explainIssue } from "./op-explain-issue.js";
import { nextSeparatingTrait } from "./op-next-separating-trait.js";
import { suggestionCheck } from "./op-suggestion-check.js";
import { traitDiff } from "./op-trait-diff.js";
import { traitFit } from "./op-trait-fit.js";
import { verifyCitation } from "./op-verify-citation.js";

export const provider: ProviderFactory = (ctx: ModuleContext): ProviderImpl => ({
  operations: {
    check: (input, invocation) => check(invocation ?? ctx, input as never),
    admit_rank: (input, invocation) => admitRank(invocation ?? ctx, input as never),
    verify_citation: (input, invocation) => verifyCitation(invocation ?? ctx, input as never),
    compose_plate: (input, invocation) => composePlate(invocation ?? ctx, input as never),
    trait_diff: (input, invocation) => traitDiff(invocation ?? ctx, input as never),
    next_separating_trait: (input, invocation) =>
      nextSeparatingTrait(invocation ?? ctx, input as never),
    explain_issue: (input, invocation) => explainIssue(invocation ?? ctx, input as never),
    trait_fit: (input, invocation) => traitFit(invocation ?? ctx, input as never),
    suggestion_check: (input, invocation) => suggestionCheck(invocation ?? ctx, input as never),
  },
});
