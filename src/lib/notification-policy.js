export function resolveAlertNotificationPolicy(config, alert, state = 'open') {
  const policies = config?.notificationPolicies;
  if (!policies?.enabled) {
    return { mode: 'realtime', intervalMinutes: 0, aggregate: false };
  }

  if (state === 'resolved' && policies.byType?.resolved) {
    return policies.byType.resolved;
  }

  const typePolicy = policies.byType?.[alert.alertType];
  if (typePolicy) return typePolicy;

  const severityPolicy = policies.bySeverity?.[alert.severity];
  if (severityPolicy) return severityPolicy;

  return { mode: 'realtime', intervalMinutes: 0, aggregate: false };
}

export function resolveUserLogPolicy(config, logEvent) {
  const cfg = config?.userLogDelivery;
  if (!cfg?.enabled) {
    return { mode: 'disabled', intervalMinutes: 0, aggregate: false };
  }

  const levels = cfg.filters?.levels || [];
  if (levels.length && !levels.includes(logEvent.level)) {
    return { mode: 'disabled', intervalMinutes: 0, aggregate: false };
  }

  const eventTypes = cfg.filters?.eventTypes || [];
  if (eventTypes.length && !eventTypes.includes(logEvent.type)) {
    return { mode: 'disabled', intervalMinutes: 0, aggregate: false };
  }

  return {
    mode: cfg.frequency?.mode || 'disabled',
    intervalMinutes: Number(cfg.frequency?.intervalMinutes || 60),
    aggregate: true
  };
}
