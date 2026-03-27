import { d1All, d1Exec, d1First } from './d1.js';
import { openOrUpdateIncident, resolveIncident } from './alert-lifecycle.js';
import { scheduleAlertNotification } from './notification-dispatcher.js';
import { dispatchAlertNow } from './notification-senders.js';
import { alertCooldownKey, alertDedupeKey } from './keys.js';

export async function sendTestAlert(env, ctx, config, options = {}) {
  const alertId = crypto.randomUUID();
  const alert = {
    alertId,
    alertType: 'test_alert',
    severity: options.severity || 'info',
    title: options.title || '测试告警',
    message: options.message || '这是一条手动触发的测试告警，用于验证通知通道是否正常。',
    payload: {
      source: 'admin_test',
      triggeredAt: Date.now(),
      channels: {
        webhook: !!config?.alerts?.channels?.webhook?.enabled,
        email: !!config?.alerts?.channels?.email?.enabled,
        opsWebhook: !!config?.alerts?.channels?.opsWebhook?.enabled,
        restfulApi: !!config?.alerts?.channels?.restfulApi?.enabled
      },
      ...options.payload
    },
    entityId: 'test',
    dedupeKey: alertDedupeKey('test_alert', 'test') + ':' + alertId
  };

  await saveAlertRecord(env, alert, 'test');

  const scheduling = await scheduleAlertNotification(env, config, alert, 'test');
  if (scheduling?.immediate || !scheduling) {
    await dispatchAlertNow(env, config, ctx, alert, 'test');
  }

  return alert;
}

export async function evaluateAlerts(env, ctx, config) {
  if (!config?.alerts?.enabled) return [];

  const now = Date.now();
  const since = now - 10 * 60 * 1000;
  const rules = config.alerts.rules || {};
  const activeAlerts = [];

  const [statusRows, dlqRow, providerRows, attemptRows] = await Promise.all([
    d1All(
      env.MAIL_DB,
      `SELECT status, COUNT(*) as count
       FROM delivery_events
       WHERE created_at >= ?
       GROUP BY status`,
      [since]
    ),
    d1First(
      env.MAIL_DB,
      `SELECT COUNT(*) as count
       FROM dlq_records
       WHERE created_at >= ?`,
      [since]
    ),
    d1All(
      env.MAIL_DB,
      `SELECT provider,
              SUM(CASE WHEN status IN ('sent','delivered') THEN 1 ELSE 0 END) as success_count,
              COUNT(*) as total_count
       FROM delivery_events
       WHERE created_at >= ?
       GROUP BY provider`,
      [since]
    ),
    d1All(
      env.MAIL_DB,
      `SELECT request_id, COUNT(*) as attempts
       FROM delivery_events
       WHERE created_at >= ?
       GROUP BY request_id`,
      [since]
    )
  ]);

  const statusMap = Object.fromEntries(statusRows.map(r => [r.status, Number(r.count || 0)]));
  const bounced = Number(statusMap.bounced || 0);
  const complained = Number(statusMap.complained || 0);
  const dlqCount = Number(dlqRow?.count || 0);

  const avgAttempts = attemptRows.length
    ? attemptRows.reduce((sum, r) => sum + Number(r.attempts || 0), 0) / attemptRows.length
    : 0;

  if (bounced >= Number(rules.bounced10m || 20)) {
    activeAlerts.push(makeAlert(
      'bounced_10m',
      'warning',
      '最近 10 分钟退信过多',
      `最近 10 分钟 bounced 数量为 ${bounced}，超过阈值 ${Number(rules.bounced10m || 20)}`,
      { bounced, threshold: Number(rules.bounced10m || 20) },
      'global'
    ));
  }

  if (complained >= Number(rules.complained10m || 1)) {
    activeAlerts.push(makeAlert(
      'complained_10m',
      'critical',
      '最近 10 分钟出现投诉',
      `最近 10 分钟 complained 数量为 ${complained}，超过阈值 ${Number(rules.complained10m || 1)}`,
      { complained, threshold: Number(rules.complained10m || 1) },
      'global'
    ));
  }

  if (dlqCount >= Number(rules.dlq10m || 10)) {
    activeAlerts.push(makeAlert(
      'dlq_10m',
      'critical',
      '最近 10 分钟 DLQ 过多',
      `最近 10 分钟 DLQ 数量为 ${dlqCount}，超过阈值 ${Number(rules.dlq10m || 10)}`,
      { dlqCount, threshold: Number(rules.dlq10m || 10) },
      'global'
    ));
  }

  if (avgAttempts >= Number(rules.avgAttempts10m || 2)) {
    activeAlerts.push(makeAlert(
      'avg_attempts_10m',
      'warning',
      '最近 10 分钟平均尝试次数偏高',
      `最近 10 分钟平均尝试次数为 ${Number(avgAttempts.toFixed(2))}，超过阈值 ${Number(rules.avgAttempts10m || 2)}`,
      { avgAttempts: Number(avgAttempts.toFixed(2)), threshold: Number(rules.avgAttempts10m || 2) },
      'global'
    ));
  }

  for (const row of providerRows) {
    const total = Number(row.total_count || 0);
    const success = Number(row.success_count || 0);
    if (!total) continue;

    const rate = (success / total) * 100;
    const threshold = Number(rules.providerSuccessRate10m || 80);

    if (rate < threshold) {
      activeAlerts.push(makeAlert(
        'provider_success_rate',
        'warning',
        `Provider ${row.provider} 成功率过低`,
        `最近 10 分钟 provider ${row.provider} 成功率为 ${Number(rate.toFixed(2))}% ，低于阈值 ${threshold}%`,
        {
          provider: row.provider,
          successRate: Number(rate.toFixed(2)),
          threshold
        },
        row.provider // 使用 provider 名称作为 entityId，实现按通道隔离
      ));
    }
  }

  const activeMap = new Map(activeAlerts.map(a => [a.dedupeKey, a]));
  const notifications = [];

  for (const alert of activeAlerts) {
    const incident = await openOrUpdateIncident(env, alert);
    const sent = await sendAlertIfNeeded(env, ctx, config, alert, incident.isNew ? 'open' : 'open_repeat');
    if (sent) notifications.push({ ...alert, state: 'open' });
  }

  const openIncidents = await d1All(
    env.MAIL_DB,
    `SELECT dedupe_key as dedupeKey, alert_type as alertType, title, severity, last_payload_json as lastPayloadJson
     FROM alert_incidents
     WHERE status = 'open'`
  );

  for (const incident of openIncidents) {
    if (activeMap.has(incident.dedupeKey)) continue;

    const resolved = await resolveIncident(env, incident.dedupeKey, { recoveredAt: Date.now() });
    if (!resolved) continue;

    const recoveryAlert = {
      alertId: crypto.randomUUID(),
      alertType: incident.alertType,
      severity: 'info',
      title: `[已恢复] ${incident.title}`,
      message: `告警 ${incident.alertType} 已恢复`,
      payload: {
        dedupeKey: incident.dedupeKey,
        recoveredAt: Date.now()
      },
      dedupeKey: `${incident.dedupeKey}:resolved`
    };

    await saveAlertRecord(env, recoveryAlert, 'resolved');
    const scheduling = await scheduleAlertNotification(env, config, recoveryAlert, 'resolved');
    if (scheduling?.immediate) {
      await dispatchAlertNow(env, config, ctx, recoveryAlert, 'resolved');
    }
    notifications.push({ ...recoveryAlert, state: 'resolved' });
  }

  return notifications;
}

function makeAlert(type, severity, title, message, payload, entityId = 'global') {
  return {
    alertId: crypto.randomUUID(),
    alertType: type,
    severity,
    title,
    message,
    payload,
    entityId,
    dedupeKey: alertDedupeKey(type, entityId)
  };
}

async function sendAlertIfNeeded(env, ctx, config, alert, state = 'open') {
  const cooldownMinutes = Number(config?.alerts?.cooldownMinutes || 10);
  const cooldownKey = alertCooldownKey(alert.alertType, alert.entityId) + `:${state}`;
  const exists = await env.MAIL_META_KV.get(cooldownKey);

  if (exists) {
    return false;
  }

  await env.MAIL_META_KV.put(cooldownKey, '1', {
    expirationTtl: cooldownMinutes * 60
  });

  await saveAlertRecord(env, alert, state);

  const scheduling = await scheduleAlertNotification(env, config, alert, state);
  if (scheduling?.immediate) {
    await dispatchAlertNow(env, config, ctx, alert, state);
  }

  return true;
}

async function saveAlertRecord(env, alert, status = 'open') {
  await d1Exec(
    env.MAIL_DB,
    `INSERT INTO alert_records
      (alert_id, alert_type, severity, title, message, dedupe_key, status, payload_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      alert.alertId,
      alert.alertType,
      alert.severity,
      alert.title,
      alert.message,
      alert.dedupeKey,
      status,
      JSON.stringify(alert.payload || {}),
      Date.now()
    ]
  );
}