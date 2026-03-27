import { d1All, d1Exec, d1First } from './d1.js';
import { putJsonToR2, putTextToR2 } from './r2.js';
import { sha256Hex } from './utils.js';

export async function getDashboardStats(env) {
  const now = Date.now();
  const last24h = now - 24 * 60 * 60 * 1000;

  const [statusRows, providerRows, trendRows, dlqRows] = await Promise.all([
    d1All(
      env.MAIL_DB,
      `SELECT status, COUNT(*) as count
       FROM delivery_events
       WHERE created_at >= ?
       GROUP BY status`,
      [last24h]
    ),
    d1All(
      env.MAIL_DB,
      `SELECT provider, COUNT(*) as count
       FROM delivery_events
       WHERE created_at >= ? AND status IN ('sent', 'delivered')
       GROUP BY provider`,
      [last24h]
    ),
    d1All(
      env.MAIL_DB,
      `SELECT CAST(created_at / 3600000 AS INTEGER) as bucket, COUNT(*) as count
       FROM delivery_events
       WHERE created_at >= ?
       GROUP BY bucket
       ORDER BY bucket ASC`,
      [last24h]
    ),
    d1All(
      env.MAIL_DB,
      `SELECT CAST(created_at / 3600000 AS INTEGER) as bucket, COUNT(*) as count
       FROM dlq_records
       WHERE created_at >= ?
       GROUP BY bucket
       ORDER BY bucket ASC`,
      [last24h]
    )
  ]);

  return {
    statusRows,
    providerRows,
    trendRows,
    dlqRows
  };
}

export async function getAttemptStats(env) {
  const row = await d1First(
    env.MAIL_DB,
    `SELECT
       COUNT(*) as totalMessages
     FROM messages`
  );

  const events = await d1All(
    env.MAIL_DB,
    `SELECT request_id, COUNT(*) as attempts
     FROM delivery_events
     GROUP BY request_id`
  );

  const totalMessages = Number(row?.totalMessages || 0);
  const totalAttempts = events.reduce((sum, x) => sum + Number(x.attempts || 0), 0);
  const avgAttempts = totalMessages > 0 ? totalAttempts / totalMessages : 0;

  return {
    totalMessages,
    totalAttempts,
    avgAttempts: Number(avgAttempts.toFixed(2))
  };
}

export async function saveDeliveryEvent(env, data, config = null) {
  const eventId = crypto.randomUUID();
  const ts = Date.now();

  const normalized = {
    eventId,
    provider: data.provider || 'unknown',
    messageId: data.messageId || data.requestId || '',
    requestId: data.requestId || '',
    idempotencyKey: data.idempotencyKey || '',
    to: data.to || '',
    subject: data.subject || '',
    status: normalizeDeliveryStatus(data.status),
    reason: String(data.reason || '').slice(0, 500),
    raw: data.raw || null
  };

  let rawR2Key = null;

  if (config?.storage?.saveRawPayloads && normalized.raw && env.MAIL_RAW_BUCKET) {
    rawR2Key = `raw/events/${normalized.requestId}/${eventId}.json`;
    await putJsonToR2(env.MAIL_RAW_BUCKET, rawR2Key, normalized.raw);
  }

  await d1Exec(
    env.MAIL_DB,
    `INSERT INTO delivery_events
      (event_id, request_id, message_id, idempotency_key, provider, status, to_email, subject, reason_short, raw_r2_key, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      eventId,
      normalized.requestId,
      normalized.messageId,
      normalized.idempotencyKey,
      normalized.provider,
      normalized.status,
      normalized.to,
      normalized.subject,
      normalized.reason,
      rawR2Key,
      ts
    ]
  );

  await d1Exec(
    env.MAIL_DB,
    `INSERT OR REPLACE INTO delivery_latest
      (message_id, request_id, provider, status, to_email, subject, reason_short, raw_r2_key, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      normalized.messageId,
      normalized.requestId,
      normalized.provider,
      normalized.status,
      normalized.to,
      normalized.subject,
      normalized.reason,
      rawR2Key,
      ts
    ]
  );

  await d1Exec(
    env.MAIL_DB,
    `INSERT OR REPLACE INTO messages
      (request_id, idempotency_key, message_id, provider, to_email, subject, body_hash, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, COALESCE((SELECT body_hash FROM messages WHERE request_id = ?), ''), ?, COALESCE((SELECT created_at FROM messages WHERE request_id = ?), ?), ?)`,
    [
      normalized.requestId,
      normalized.idempotencyKey,
      normalized.messageId,
      normalized.provider,
      normalized.to,
      normalized.subject,
      normalized.requestId,
      normalized.status,
      normalized.requestId,
      ts,
      ts
    ]
  );

  return {
    ...normalized,
    rawR2Key,
    createdAt: ts
  };
}

export async function saveMessageAccepted(env, job, config = null) {
  let bodyHash = '';
  let bodyR2Key = null;

  if (job.body) {
    bodyHash = await sha256Hex(job.body);

    if (config?.storage?.saveMailBodyToR2 && env.MAIL_RAW_BUCKET) {
      bodyR2Key = `raw/body/${job.requestId}/${bodyHash}.html`;
      await putTextToR2(env.MAIL_RAW_BUCKET, bodyR2Key, job.body, 'text/html; charset=utf-8');
    }
  }

  await d1Exec(
    env.MAIL_DB,
    `INSERT OR REPLACE INTO messages
      (request_id, idempotency_key, message_id, provider, to_email, subject, body_hash, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      job.requestId,
      job.idempotencyKey,
      '',
      '',
      job.to,
      job.subject,
      bodyHash,
      'queued',
      Date.now(),
      Date.now()
    ]
  );

  return { bodyHash, bodyR2Key };
}

export async function listLatestDeliveries(env, limit = 100) {
  return await d1All(
    env.MAIL_DB,
    `SELECT message_id, request_id, provider, status, to_email as to, subject, reason_short as reason, raw_r2_key as rawR2Key, updated_at
     FROM delivery_latest
     ORDER BY updated_at DESC
     LIMIT ?`,
    [limit]
  );
}

export async function getDeliveryEventsByMessageId(env, messageId, limit = 100) {
  return await d1All(
    env.MAIL_DB,
    `SELECT event_id, request_id, message_id, idempotency_key, provider, status, to_email as to, subject, reason_short as reason, raw_r2_key as rawR2Key, created_at
     FROM delivery_events
     WHERE message_id = ?
     ORDER BY created_at ASC
     LIMIT ?`,
    [messageId, limit]
  );
}

export async function saveDlqRecord(env, payload, config = null) {
  let rawR2Key = null;
  let bodyR2Key = null;

  if (env.MAIL_RAW_BUCKET) {
    rawR2Key = `raw/dlq/${payload.requestId}/${Date.now()}.json`;
    await putJsonToR2(env.MAIL_RAW_BUCKET, rawR2Key, payload);

    if (payload.body && config?.storage?.saveMailBodyToR2) {
      const bodyHash = await sha256Hex(payload.body);
      bodyR2Key = `raw/dlq-body/${payload.requestId}/${bodyHash}.html`;
      await putTextToR2(env.MAIL_RAW_BUCKET, bodyR2Key, payload.body, 'text/html; charset=utf-8');
    }
  }

  await d1Exec(
    env.MAIL_DB,
    `INSERT OR REPLACE INTO dlq_records
      (request_id, idempotency_key, to_email, subject, reason_short, provider_attempts_json, body_r2_key, raw_r2_key, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      payload.requestId,
      payload.idempotencyKey || '',
      payload.to || '',
      payload.subject || '',
      String(payload.reason || '').slice(0, 500),
      JSON.stringify(payload.providerAttempts || {}),
      bodyR2Key,
      rawR2Key,
      Date.now()
    ]
  );
}

export async function listDlqRecords(env, limit = 100) {
  return await d1All(
    env.MAIL_DB,
    `SELECT request_id as requestId, idempotency_key as idempotencyKey, to_email as to, subject, reason_short as reason,
            provider_attempts_json as providerAttemptsJson, body_r2_key as bodyR2Key, raw_r2_key as rawR2Key, created_at
     FROM dlq_records
     ORDER BY created_at DESC
     LIMIT ?`,
    [limit]
  );
}

export async function getDlqRecordByRequestId(env, requestId) {
  return await env.MAIL_DB
    .prepare(
      `SELECT request_id as requestId, idempotency_key as idempotencyKey, to_email as to, subject, reason_short as reason,
              provider_attempts_json as providerAttemptsJson, body_r2_key as bodyR2Key, raw_r2_key as rawR2Key, created_at
       FROM dlq_records
       WHERE request_id = ?`
    )
    .bind(requestId)
    .first();
}

export async function listLatestDeliveriesWithFilter(env, options = {}) {
  const {
    status = '',
    provider = '',
    to = '',
    requestId = '',
    messageId = '',
    limit = 20,
    offset = 0
  } = options;

  const where = [];
  const params = [];

  if (status) {
    where.push('status = ?');
    params.push(status);
  }
  if (provider) {
    where.push('provider = ?');
    params.push(provider);
  }
  if (to) {
    where.push('to_email LIKE ?');
    params.push(`%${to}%`);
  }
  if (requestId) {
    where.push('request_id = ?');
    params.push(requestId);
  }
  if (messageId) {
    where.push('message_id = ?');
    params.push(messageId);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const items = await d1All(
    env.MAIL_DB,
    `SELECT message_id, request_id, provider, status, to_email as to, subject, reason_short as reason, raw_r2_key as rawR2Key, updated_at
     FROM delivery_latest
     ${whereSql}
     ORDER BY updated_at DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  const totalRow = await d1First(
    env.MAIL_DB,
    `SELECT COUNT(*) as total
     FROM delivery_latest
     ${whereSql}`,
    params
  );

  return {
    items,
    total: Number(totalRow?.total || 0),
    limit,
    offset
  };
}

export async function listDlqRecordsWithFilter(env, options = {}) {
  const {
    to = '',
    requestId = '',
    reason = '',
    limit = 20,
    offset = 0
  } = options;

  const where = [];
  const params = [];

  if (to) {
    where.push('to_email LIKE ?');
    params.push(`%${to}%`);
  }
  if (requestId) {
    where.push('request_id = ?');
    params.push(requestId);
  }
  if (reason) {
    where.push('reason_short LIKE ?');
    params.push(`%${reason}%`);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const items = await d1All(
    env.MAIL_DB,
    `SELECT request_id as requestId, idempotency_key as idempotencyKey, to_email as to, subject, reason_short as reason,
            provider_attempts_json as providerAttemptsJson, body_r2_key as bodyR2Key, raw_r2_key as rawR2Key, created_at
     FROM dlq_records
     ${whereSql}
     ORDER BY created_at DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  const totalRow = await d1First(
    env.MAIL_DB,
    `SELECT COUNT(*) as total
     FROM dlq_records
     ${whereSql}`,
    params
  );

  return {
    items,
    total: Number(totalRow?.total || 0),
    limit,
    offset
  };
}

function normalizeDeliveryStatus(status) {
  const s = String(status || '').toLowerCase();
  if (['sent', 'accepted', 'queued'].includes(s)) return 'sent';
  if (['delivered', 'delivery.succeeded'].includes(s)) return 'delivered';
  if (['bounced', 'bounce', 'delivery.failed', 'failed'].includes(s)) return 'bounced';
  if (['complained', 'complaint'].includes(s)) return 'complained';
  if (['deferred', 'delayed'].includes(s)) return 'deferred';
  return s || 'unknown';
}
