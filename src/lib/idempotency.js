import { httpError } from './errors.js';
import { sha256Hex } from './utils.js';

const IDEMPOTENCY_PREFIX = 'idempotency';

export async function resolveIdempotencyKey(request, body) {
  const rawKey =
    request.headers.get('idempotency-key') ||
    request.headers.get('x-idempotency-key') ||
    '';

  if (rawKey) {
    return rawKey.trim();
  }

  const fingerprint = JSON.stringify({
    to: body?.to || '',
    subject: body?.subject || '',
    body: body?.body || ''
  });

  return 'auto-' + await sha256Hex(fingerprint);
}

export async function ensureNotDuplicated(env, idempotencyKey) {
  const key = `${IDEMPOTENCY_PREFIX}:lock:${idempotencyKey}`;
  const existing = await env.MAIL_META_KV.get(key, { type: 'json' });

  if (existing?.status === 'queued' || existing?.status === 'sent') {
    throw httpError(409, 'duplicate_request', '重复请求，邮件已处理或正在处理中');
  }

  return key;
}

export async function markQueued(env, idempotencyKey, payload) {
  const key = `${IDEMPOTENCY_PREFIX}:lock:${idempotencyKey}`;
  await env.MAIL_META_KV.put(
    key,
    JSON.stringify({
      status: 'queued',
      requestId: payload.requestId,
      to: payload.to,
      createdAt: Date.now()
    }),
    { expirationTtl: 86400 * 3 }
  );
}

export async function markSent(env, idempotencyKey, payload) {
  const key = `${IDEMPOTENCY_PREFIX}:lock:${idempotencyKey}`;
  await env.MAIL_META_KV.put(
    key,
    JSON.stringify({
      status: 'sent',
      requestId: payload.requestId,
      provider: payload.provider,
      sentAt: Date.now()
    }),
    { expirationTtl: 86400 * 7 }
  );
}

export async function markFailed(env, idempotencyKey, payload) {
  const key = `${IDEMPOTENCY_PREFIX}:lock:${idempotencyKey}`;
  await env.MAIL_META_KV.put(
    key,
    JSON.stringify({
      status: 'failed',
      requestId: payload.requestId,
      reason: payload.reason || '',
      failedAt: Date.now()
    }),
    { expirationTtl: 86400 }
  );
}
