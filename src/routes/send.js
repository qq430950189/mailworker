import { authenticateSendApi } from '../lib/auth.js';
import { validateMessagePayload } from '../lib/config.js';
import { enforceRateLimit } from '../lib/rate-limit.js';
import { json } from '../lib/response.js';
import { sha256Hex } from '../lib/utils.js';
import { saveMessageAccepted } from '../lib/delivery-store.js';
import { getConfigCached } from '../lib/cache.js';
import { logInfo } from '../lib/logger.js';
import { httpError } from '../lib/errors.js';
import {
  resolveIdempotencyKey,
  ensureNotDuplicated,
  markQueued
} from '../lib/idempotency.js';

export async function handleSend(request, env, ctx, requestId) {
  authenticateSendApi(request, env);

  let body;
  try {
    body = await request.json();
  } catch {
    throw httpError(400, 'invalid_json', '请求 JSON 格式错误');
  }

  validateMessagePayload(body);

  const ip = request.headers.get('cf-connecting-ip') || '0.0.0.0';
  const apiKey = request.headers.get('x-api-key') || '';
  const idempotencyKey = await resolveIdempotencyKey(request, body);

  await ensureNotDuplicated(env, idempotencyKey);

  await enforceRateLimit(env, {
    ip,
    apiKey,
    to: body.to
  });

  const job = {
    requestId,
    idempotencyKey,
    createdAt: Date.now(),
    attempt: 0,
    providerAttempts: {},
    to: body.to.trim(),
    subject: body.subject.trim(),
    body: body.body,
    meta: {
      ip,
      userAgent: request.headers.get('user-agent') || '',
      apiKeyHash: await sha256Hex(apiKey)
    }
  };

  if (!env.MAIL_QUEUE) {
    throw httpError(500, 'queue_not_bound', 'MAIL_QUEUE 未绑定');
  }

  await env.MAIL_QUEUE.send(job);
  const config = await getConfigCached(env, ctx);
  await saveMessageAccepted(env, job, config);
  await markQueued(env, idempotencyKey, job);

  ctx.waitUntil(
    logInfo(env, {
      type: 'mail_queued',
      requestId,
      idempotencyKey,
      to: body.to,
      ts: Date.now()
    })
  );

  return json({
    success: true,
    requestId,
    idempotencyKey,
    queued: true,
    message: '邮件已进入队列'
  }, 202);
}
