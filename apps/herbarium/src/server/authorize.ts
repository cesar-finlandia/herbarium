// apps/herbarium/src/server/authorize.ts — the operator guard (DP-APP-HOST §5.7).
//
// The operator's operations are refused to everyone else; every other envelope is
// allowed. The guard is passed to the server host as its `authorize` hook and enforced by
// the modules route before dispatch, so the refusal is identical either way: `403` with
// `module.forbidden`. (The two operator operations declare `requiredAction: null` in their
// locked contracts, so the transport never consults the host hook for them; the route
// enforcement is what refuses a non-operator.)
export const OPERATOR_OPERATIONS: readonly string[] = ["workspace.operate_platform", "settings.set_operator_flag"];

// An invited person is not a member of the owner's account: without this list a
// caller naming another account could call every operation on that account's
// server data. A non-owner (or unknown role) may call only these circle
// operations. Everything else on the named account answers 403 `module.forbidden`.
export const MEMBER_OPERATIONS: readonly string[] = [
  "circle.accept_invitation",
  "circle.activity_timeline",
  "circle.post_comment",
  "circle.remove_comment",
  "circle.suggest_species",
  "circle.validate_record",
  "circle.share_scope",
  "circle.list_shared",
  "circle.read_shared",
];

export function memberAllowed(module: string, operation: string, role: string | undefined): boolean {
  if (role === "owner" || role === "admin") return true;
  return MEMBER_OPERATIONS.includes(`${module}.${operation}`);
}

export function authorize(
  operator: boolean,
): (envelope: { module: string; operation: string }, action: string) => boolean {
  return (envelope) => {
    if (operator) return true;
    return !OPERATOR_OPERATIONS.includes(`${envelope.module}.${envelope.operation}`);
  };
}
