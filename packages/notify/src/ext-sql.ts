export const EXT_SQL = {
  pushDeleteForDevice: "DELETE FROM push_subscriptions WHERE tenant_id=$1 AND device_id=$2",
  pushCountForTenant: "SELECT COUNT(*) AS n FROM push_subscriptions WHERE tenant_id=$1",
  pushInsert: "INSERT INTO push_subscriptions(subscription_id, tenant_id, device_id, endpoint, p256dh_b64, auth_b64, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)",
  pushListForTenant: "SELECT subscription_id, tenant_id, device_id, endpoint, p256dh_b64, auth_b64, created_at FROM push_subscriptions WHERE tenant_id=$1 ORDER BY created_at ASC, subscription_id ASC",
  pushDeleteById: "DELETE FROM push_subscriptions WHERE tenant_id=$1 AND subscription_id=$2",
  noticeInsert: "INSERT INTO inapp_notices(notice_id, tenant_id, category, title, body, link_url, created_at, read_at) VALUES ($1,$2,$3,$4,$5,$6,$7,NULL)",
  noticeTrim: "DELETE FROM inapp_notices WHERE tenant_id=$1 AND notice_id NOT IN (SELECT notice_id FROM inapp_notices WHERE tenant_id=$1 ORDER BY created_at DESC, notice_id DESC LIMIT 100) RETURNING notice_id",
  noticeList: "SELECT notice_id, tenant_id, category, title, body, link_url, created_at, read_at FROM inapp_notices WHERE tenant_id=$1 AND created_at >= $2 ORDER BY created_at DESC, notice_id DESC LIMIT $3",
  noticeMarkRead: "UPDATE inapp_notices SET read_at=$3 WHERE tenant_id=$1 AND notice_id=$2 AND read_at IS NULL",
  noticeCountUnread: "SELECT COUNT(*) AS n FROM inapp_notices WHERE tenant_id=$1 AND read_at IS NULL AND created_at >= $2",
  noticePurge: "DELETE FROM inapp_notices WHERE created_at < $1 RETURNING notice_id",
} as const;
