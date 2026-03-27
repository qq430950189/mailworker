import { enqueueNotificationEvent, claimPendingNotifications, markNotificationSent, groupNotifications } from './notification-buffer.js';
import { resolveAlertNotificationPolicy, resolveUserLogPolicy } from './notification-policy.js';

export async function scheduleAlertNotification(env, config, alert, state = 'open') {
  const policy = resolveAlertNotificationPolicy(config, alert, state);

  if (policy.mode === 'disabled') return;
  if (policy.mode === 'realtime') {
    return {
      immediate: true,
      aggregate: false,
      intervalMinutes: 0
    };
  }

  const availableAt = Date.now() + Number(policy.intervalMinutes || 5) * 60 * 1000;

  await enqueueNotificationEvent(env, {
    category: 'alert',
    eventType: state === 'resolved' ? 'resolved' : alert.alertType,
    severity: alert.severity,
    dedupeGroup: `${alert.alertType}:${state}`,
    payload: {
      alert,
      state
    },
    availableAt
  });

  return {
    immediate: false,
    aggregate: !!policy.aggregate,
    intervalMinutes: Number(policy.intervalMinutes || 5)
  };
}

export async function scheduleUserLogNotification(env, config, logEvent) {
  const policy = resolveUserLogPolicy(config, logEvent);
  if (policy.mode === 'disabled') return null;

  if (policy.mode === 'realtime') {
    return { immediate: true };
  }

  await enqueueNotificationEvent(env, {
    category: 'user_log',
    eventType: logEvent.type || 'generic',
    severity: logEvent.level || 'info',
    dedupeGroup: `${logEvent.type || 'generic'}:${logEvent.level || 'info'}`,
    payload: logEvent,
    availableAt: Date.now() + Number(policy.intervalMinutes || 60) * 60 * 1000
  });

  return { immediate: false };
}

export async function flushNotificationDigests(env, config, ctx) {
  const alertRows = await claimPendingNotifications(env, 'alert', Date.now(), 200);
  const logRows = await claimPendingNotifications(env, 'user_log', Date.now(), 200);

  const alertGroups = await groupNotifications(alertRows);
  const logGroups = await groupNotifications(logRows);

  for (const group of alertGroups) {
    await sendAlertDigest(env, config, ctx, group);
    await markNotificationSent(env, group.items.map(x => x.queueId));
  }

  for (const group of logGroups) {
    await sendUserLogDigest(env, config, ctx, group);
    await markNotificationSent(env, group.items.map(x => x.queueId));
  }
}

async function sendAlertDigest(env, config, ctx, group) {
  const first = group.items[0];
  const count = group.items.length;

  const syntheticAlert = {
    alertId: crypto.randomUUID(),
    alertType: `digest_${group.eventType}`,
    severity: first.severity || 'warning',
    title: `告警汇总（${group.eventType}）`,
    message: `共有 ${count} 条告警被汇总发送`,
    payload: {
      count,
      items: group.items.map(x => x.payload)
    },
    dedupeKey: `digest:${group.eventType}:${Date.now()}`
  };

  const { dispatchAlertNow } = await import('./notification-senders.js');
  await dispatchAlertNow(env, config, ctx, syntheticAlert, 'digest');
}

async function sendUserLogDigest(env, config, ctx, group) {
  const { dispatchUserLogNow } = await import('./notification-senders.js');

  await dispatchUserLogNow(env, config, ctx, {
    type: 'user_log_digest',
    level: group.severity || 'info',
    category: group.eventType,
    items: group.items.map(x => x.payload)
  });
}
