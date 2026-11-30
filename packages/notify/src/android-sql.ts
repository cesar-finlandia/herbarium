// The statements of the Android push registry. They are kept apart from EXT_SQL (whose size an existing test pins) so the Web Push registry and its tests are unchanged.
export const ANDROID_SQL = {
  tokenDeleteForDevice: "DELETE FROM android_push_tokens WHERE tenant_id=$1 AND device_id=$2",
  tokenCountForTenant: "SELECT COUNT(*) AS n FROM android_push_tokens WHERE tenant_id=$1",
  tokenInsert: "INSERT INTO android_push_tokens(token_id, tenant_id, device_id, token, created_at) VALUES ($1,$2,$3,$4,$5)",
  tokenListForTenant: "SELECT token_id, tenant_id, device_id, token, created_at FROM android_push_tokens WHERE tenant_id=$1 ORDER BY created_at ASC, token_id ASC",
  tokenDeleteById: "DELETE FROM android_push_tokens WHERE tenant_id=$1 AND token_id=$2",
} as const;
