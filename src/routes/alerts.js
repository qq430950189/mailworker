import { authenticateAdmin } from '../lib/auth.js';
import { json } from '../lib/response.js';
import { d1All } from '../lib/d1.js';

export async function handleAlerts(request, env) {
  authenticateAdmin(request, env);

  const items = await d1All(
    env.MAIL_DB,
    `SELECT alert_id as alertId, alert_type as alertType, severity, title, message, dedupe_key as dedupeKey,
            status, payload_json as payloadJson, created_at
     FROM alert_records
     ORDER BY created_at DESC
     LIMIT 100`
  );

  return json({
    success: true,
    items
  });
}
