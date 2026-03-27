import { d1All, d1Exec, d1First } from './d1.js';

export async function getOpenIncidentByDedupeKey(env, dedupeKey) {
  return await d1First(
    env.MAIL_DB,
    `SELECT incident_id as incidentId, dedupe_key as dedupeKey, alert_type as alertType, severity, title, status,
            first_triggered_at as firstTriggeredAt, last_triggered_at as lastTriggeredAt,
            resolved_at as resolvedAt, last_payload_json as lastPayloadJson
     FROM alert_incidents
     WHERE dedupe_key = ?`,
    [dedupeKey]
  );
}

export async function openOrUpdateIncident(env, alert) {
  const existing = await getOpenIncidentByDedupeKey(env, alert.dedupeKey);

  if (!existing) {
    const incidentId = crypto.randomUUID();
    await d1Exec(
      env.MAIL_DB,
      `INSERT INTO alert_incidents
        (incident_id, dedupe_key, alert_type, severity, title, status, first_triggered_at, last_triggered_at, resolved_at, last_payload_json)
       VALUES (?, ?, ?, ?, ?, 'open', ?, ?, NULL, ?)`,
      [
        incidentId,
        alert.dedupeKey,
        alert.alertType,
        alert.severity,
        alert.title,
        Date.now(),
        Date.now(),
        JSON.stringify(alert.payload || {})
      ]
    );

    return {
      incidentId,
      isNew: true,
      status: 'open'
    };
  }

  await d1Exec(
    env.MAIL_DB,
    `UPDATE alert_incidents
     SET severity = ?, title = ?, status = 'open', last_triggered_at = ?, resolved_at = NULL, last_payload_json = ?
     WHERE dedupe_key = ?`,
    [
      alert.severity,
      alert.title,
      Date.now(),
      JSON.stringify(alert.payload || {}),
      alert.dedupeKey
    ]
  );

  return {
    incidentId: existing.incidentId,
    isNew: false,
    status: 'open'
  };
}

export async function resolveIncident(env, dedupeKey, payload = {}) {
  const existing = await getOpenIncidentByDedupeKey(env, dedupeKey);
  if (!existing || existing.status === 'resolved') return null;

  await d1Exec(
    env.MAIL_DB,
    `UPDATE alert_incidents
     SET status = 'resolved', resolved_at = ?, last_payload_json = ?
     WHERE dedupe_key = ?`,
    [
      Date.now(),
      JSON.stringify(payload || {}),
      dedupeKey
    ]
  );

  return {
    incidentId: existing.incidentId,
    dedupeKey,
    alertType: existing.alertType,
    title: existing.title,
    severity: existing.severity,
    resolved: true
  };
}

export async function listRecentIncidents(env, limit = 100) {
  return await d1All(
    env.MAIL_DB,
    `SELECT incident_id as incidentId, dedupe_key as dedupeKey, alert_type as alertType, severity, title,
            status, first_triggered_at as firstTriggeredAt, last_triggered_at as lastTriggeredAt,
            resolved_at as resolvedAt, last_payload_json as lastPayloadJson
     FROM alert_incidents
     ORDER BY last_triggered_at DESC
     LIMIT ?`,
    [limit]
  );
}
