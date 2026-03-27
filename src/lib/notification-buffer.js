import { d1All, d1Exec, d1First } from './d1.js';

export async function enqueueNotificationEvent(env, event) {
  await d1Exec(
    env.MAIL_DB,
    `INSERT INTO notification_queue
      (queue_id, category, event_type, severity, dedupe_group, payload_json, status, available_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
    [
      crypto.randomUUID(),
      event.category,
      event.eventType,
      event.severity,
      event.dedupeGroup,
      JSON.stringify(event.payload || {}),
      event.availableAt || Date.now(),
      Date.now()
    ]
  );
}

export async function claimPendingNotifications(env, category, now = Date.now(), limit = 100) {
  // 使用原子操作：在一条语句中完成选择和标记
  // 先获取待处理的记录 ID
  const rows = await d1All(
    env.MAIL_DB,
    `SELECT queue_id as queueId, category, event_type as eventType, severity, dedupe_group as dedupeGroup,
            payload_json as payloadJson, status, available_at as availableAt, created_at as createdAt
     FROM notification_queue
     WHERE category = ? AND status = 'pending' AND available_at <= ?
     ORDER BY created_at ASC
     LIMIT ?`,
    [category, now, limit]
  );

  if (!rows.length) return [];

  // 批量更新状态，使用原子条件：只有 status='pending' 才更新
  // 这样即使并发请求，每条记录也只会被一个请求成功 claim
  const queueIds = rows.map(r => r.queueId);
  const claimedRows = [];

  for (const row of rows) {
    // 使用原子更新：只有当 status 仍为 'pending' 时才更新
    const result = await env.MAIL_DB.prepare(
      `UPDATE notification_queue
       SET status = 'processing'
       WHERE queue_id = ? AND status = 'pending'`
    ).bind(row.queueId).run();
    
    // 检查是否成功更新（affected rows > 0）
    if (result?.meta?.changes > 0) {
      claimedRows.push(row);
    }
  }

  return claimedRows;
}

export async function markNotificationSent(env, queueIds = []) {
  if (!queueIds.length) return;
  for (const id of queueIds) {
    await d1Exec(
      env.MAIL_DB,
      `UPDATE notification_queue
       SET status = 'sent'
       WHERE queue_id = ?`,
      [id]
    );
  }
}

export async function groupNotifications(rows) {
  const map = new Map();

  for (const row of rows) {
    // 使用 category + eventType + dedupeGroup 作为分组 key
    const key = `${row.category}:${row.eventType}:${row.dedupeGroup || 'default'}`;
    if (!map.has(key)) {
      map.set(key, []);
    }
    map.get(key).push({
      ...row,
      payload: safeParseJson(row.payloadJson)
    });
  }

  return [...map.entries()].map(([groupKey, items]) => ({
    groupKey,
    category: items[0]?.category || '',
    eventType: items[0]?.eventType || '',
    severity: items[0]?.severity || '',
    items
  }));
}

function safeParseJson(text) {
  try {
    return JSON.parse(text || '{}');
  } catch {
    return {};
  }
}
