import { httpError } from './errors.js';
import { getJsonFromR2, getTextFromR2 } from './r2.js';

export async function replayDlqRecord(env, record) {
  if (!env.MAIL_QUEUE) {
    throw httpError(500, 'queue_not_bound', 'MAIL_QUEUE 未绑定');
  }

  if (!record?.to || !record?.subject) {
    throw httpError(400, 'invalid_dlq_record', 'DLQ 记录缺少必要字段');
  }

  const replayRequestId = crypto.randomUUID();

  // 尝试从 R2 恢复邮件正文
  let body = record.body || '';
  
  if (!body && record.bodyR2Key && env.MAIL_RAW_BUCKET) {
    try {
      body = await getTextFromR2(env.MAIL_RAW_BUCKET, record.bodyR2Key);
    } catch (e) {
      console.error('Failed to read body from R2:', record.bodyR2Key, e);
    }
  }
  
  // 如果还是没有正文，尝试从原始 payload 中提取
  if (!body && record.rawR2Key && env.MAIL_RAW_BUCKET) {
    try {
      const rawPayload = await getJsonFromR2(env.MAIL_RAW_BUCKET, record.rawR2Key);
      if (rawPayload?.body) {
        body = rawPayload.body;
      }
    } catch (e) {
      console.error('Failed to read raw payload from R2:', record.rawR2Key, e);
    }
  }

  // 解析之前的 provider 尝试记录
  let previousProviderAttempts = {};
  try {
    if (record.providerAttemptsJson) {
      previousProviderAttempts = JSON.parse(record.providerAttemptsJson);
    }
  } catch (e) {
    // 忽略解析错误
  }

  const job = {
    requestId: replayRequestId,
    idempotencyKey: `replay-${record.requestId}-${Date.now()}`,
    createdAt: Date.now(),
    attempt: 0,
    providerAttempts: {}, // 重置 provider 尝试记录，让调度器重新选择
    to: record.to,
    subject: record.subject,
    body: body,
    meta: {
      replayOf: record.requestId || '',
      source: 'dlq-replay',
      previousProviderAttempts
    }
  };

  await env.MAIL_QUEUE.send(job);

  return {
    requestId: replayRequestId,
    replayOf: record.requestId || '',
    to: job.to,
    hasBody: !!body
  };
}
