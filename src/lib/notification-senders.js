export async function dispatchAlertNow(env, config, ctx, alert, state = 'open') {
  const channels = config?.alerts?.channels || {};
  const tasks = [];

  if (channels.webhook?.enabled && channels.webhook?.url) {
    tasks.push(sendDefaultWebhookAlert(channels.webhook, alert, state));
  }

  if (channels.opsWebhook?.enabled && channels.opsWebhook?.url) {
    tasks.push(sendOpsWebhookAlert(channels.opsWebhook, alert, state));
  }

  if (channels.restfulApi?.enabled && channels.restfulApi?.url) {
    tasks.push(sendRestfulApiAlert(channels.restfulApi, alert, state));
  }

  if (channels.email?.enabled && channels.email?.to && env.MAIL_QUEUE) {
    tasks.push(sendEmailAlert(env, channels.email, alert, state));
  }

  await Promise.allSettled(tasks);
}

export async function dispatchUserLogNow(env, config, ctx, payload) {
  const channels = config?.userLogDelivery?.channels || {};
  const tasks = [];

  if (channels.webhook?.enabled && channels.webhook?.url) {
    tasks.push(sendUserWebhook(channels.webhook, payload));
  }

  if (channels.email?.enabled && channels.email?.to && env.MAIL_QUEUE) {
    tasks.push(sendUserLogEmail(env, channels.email, payload));
  }

  await Promise.allSettled(tasks);
}

async function sendDefaultWebhookAlert(webhookConfig, alert, state) {
  const body = JSON.stringify({
    source: 'mail-worker-alert',
    ts: Date.now(),
    state,
    alert
  });

  const headers = { 'Content-Type': 'application/json' };
  if (webhookConfig.secret) {
    headers['Authorization'] = `Bearer ${webhookConfig.secret}`;
  }

  await fetch(webhookConfig.url, { method: 'POST', headers, body });
}

async function sendOpsWebhookAlert(channelConfig, alert, state) {
  const payload = renderTemplate(channelConfig.template, {
    state,
    severity: alert.severity,
    title: alert.title,
    message: alert.message,
    alertType: alert.alertType,
    payload: JSON.stringify(alert.payload || {}),
    ts: String(Date.now())
  });

  const headers = { 'Content-Type': 'application/json' };
  if (channelConfig.secret) {
    headers['Authorization'] = `Bearer ${channelConfig.secret}`;
  }

  await fetch(channelConfig.url, { method: 'POST', headers, body: payload });
}

async function sendRestfulApiAlert(channelConfig, alert, state) {
  let headers = { 'Content-Type': 'application/json' };
  if (channelConfig.headersJson) {
    try {
      headers = { ...headers, ...JSON.parse(channelConfig.headersJson) };
    } catch {
      // headersJson 解析失败时使用默认 headers
      console.error('Failed to parse headersJson for REST API alert');
    }
  }

  const body = renderTemplate(channelConfig.bodyTemplate, {
    state,
    severity: alert.severity,
    title: alert.title,
    message: alert.message,
    alertType: alert.alertType,
    payload: JSON.stringify(alert.payload || {}),
    ts: String(Date.now())
  });

  await fetch(channelConfig.url, {
    method: channelConfig.method || 'POST',
    headers,
    body
  });
}

async function sendEmailAlert(env, emailConfig, alert, state) {
  await env.MAIL_QUEUE.send({
    requestId: crypto.randomUUID(),
    idempotencyKey: `alert-${state}-${Date.now()}`,
    createdAt: Date.now(),
    attempt: 0,
    providerAttempts: {},
    to: emailConfig.to,
    subject: `[MailWorker Alert][${state}] ${alert.title}`,
    body: `<h2>${escapeHtml(alert.title)}</h2><p>${escapeHtml(alert.message)}</p><p>State: ${escapeHtml(state)}</p><pre>${escapeHtml(JSON.stringify(alert.payload || {}, null, 2))}</pre>`,
    meta: { source: 'alert-email' }
  });
}

async function sendUserWebhook(webhookConfig, payload) {
  const headers = { 'Content-Type': 'application/json' };
  if (webhookConfig.secret) {
    headers['Authorization'] = `Bearer ${webhookConfig.secret}`;
  }

  await fetch(webhookConfig.url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      source: 'mail-worker-user-log',
      ts: Date.now(),
      payload
    })
  });
}

async function sendUserLogEmail(env, emailConfig, payload) {
  await env.MAIL_QUEUE.send({
    requestId: crypto.randomUUID(),
    idempotencyKey: `user-log-${Date.now()}`,
    createdAt: Date.now(),
    attempt: 0,
    providerAttempts: {},
    to: emailConfig.to,
    subject: `[MailWorker Log] ${new Date().toISOString()}`,
    body: `<h2>用户日志摘要</h2><pre>${escapeHtml(JSON.stringify(payload, null, 2))}</pre>`,
    meta: { source: 'user-log-email' }
  });
}

function renderTemplate(template, data) {
  if (!template) {
    return JSON.stringify(data);
  }

  let output = String(template);
  for (const [key, value] of Object.entries(data)) {
    output = output.replaceAll(`{{${key}}}`, String(value));
  }
  return output;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
