import type { ModuleContext, ProviderFactory, ProviderImpl } from "@fp/contract";
import { getSettings } from "./op-get-settings.js";
import { setSettings } from "./op-set-settings.js";
import { setCaps } from "./op-set-caps.js";
import { requestExport } from "./op-request-export.js";
import { requestDeletion } from "./op-request-deletion.js";
import { setOperatorFlag } from "./op-set-operator-flag.js";
import { spendSummary } from "./op-spend-summary.js";
import { accountProfile } from "./op-account-profile.js";
import { operatorFlags } from "./op-operator-flags.js";

export const provider: ProviderFactory = (ctx: ModuleContext): ProviderImpl => ({
  operations: {
    get_settings: (input, invocation) => getSettings(invocation ?? ctx, input as never),
    set_settings: (input, invocation) => setSettings(invocation ?? ctx, input as never),
    set_caps: (input, invocation) => setCaps(invocation ?? ctx, input as never),
    request_export: (input, invocation) => requestExport(invocation ?? ctx, input as never),
    request_deletion: (input, invocation) => requestDeletion(invocation ?? ctx, input as never),
    set_operator_flag: (input, invocation) => setOperatorFlag(invocation ?? ctx, input as never),
    spend_summary: (input, invocation) => spendSummary(invocation ?? ctx, input as never),
    account_profile: (input, invocation) => accountProfile(invocation ?? ctx, input as never),
    operator_flags: (input, invocation) => operatorFlags(invocation ?? ctx, input as never),
  },
});
