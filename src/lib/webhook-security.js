import { httpError } from './errors.js';

const WEBHOOK_REPLAY_PREFIX = 'webhook-replay';

export async function verifyWebhookRequest(request, env, provider, rawBody) {
  const timestamp = request.headers.get('x-webhook-timestamp') || '';
  const signature = request.headers.get('x-webhook-signature') || '';

  if (!timestamp) {
    throw httpError(401, 'missing_webhook_timestamp', '缺少 webhook 时间戳');
  }

  if (!signature) {
    throw httpError(401, 'missing_webhook_signature', '缺少 webhook 签名');
  }

  validateTimestamp(timestamp);
  await preventReplay(env, provider, timestamp, signature);

  const secret = getWebhookSecret(env, provider);
  if (!secret) {
    throw httpError(500, 'missing_webhook_secret', `未配置  webhook secret`);
  }

  const ok = await verifyHmacSignature(secret, timestamp, rawBody, signature);
  if (!ok) {
    throw httpError(401, 'invalid_webhook_signature', 'Webhook 签名校验失败');
  }
}

function getWebhookSecret(env, provider) {
  if (provider === 'resend') return env.RESEND_WEBHOOK_SECRET || '';
  if (provider === 'graph') return env.GRAPH_WEBHOOK_SECRET || '';
  if (provider === 'smtp') return env.SMTP_WEBHOOK_SECRET || '';
  return '';
}

function validateTimestamp(timestamp) {
  const ts = Number(timestamp);
  if (!Number.isFinite(ts)) {
    throw httpError(401, 'invalid_webhook_timestamp', 'Webhook 时间戳无效');
  }

  const now = Date.now();
  const diff = Math.abs(now - ts);

  if (diff > 5 * 60 * 1000) {
    throw httpError(401, 'expired_webhook_timestamp', 'Webhook 请求已过期');
  }
}

async function preventReplay(env, provider, timestamp, signature) {
  // 使用 provider + timestamp + signature 组成唯一的 replay key
  const replayKey = `${WEBHOOK_REPLAY_PREFIX}:${provider}:${timestamp}:${signature}`;
  const exists = await env.MAIL_META_KV.get(replayKey);

  if (exists) {
    throw httpError(409, 'webhook_replay_detected', 'Webhook 重放攻击已拦截');
  }

  await env.MAIL_META_KV.put(replayKey, '1', {
    expirationTtl: 5 * 60
  });
}

async function verifyHmacSignature(secret, timestamp, rawBody, signature) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  // payload 格式：timestamp.rawBody
  const payload = `${timestamp}.${rawBody}`;
  const mac = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  const expected = bufferToHex(mac);

  return safeEqual(expected, normalizeSignature(signature));
}

function normalizeSignature(signature) {
  return String(signature).trim().replace(/^sha256=/i, '').toLowerCase();
}

function bufferToHex(buffer) {
  return [...new Uint8Array(buffer)]
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false;

  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}
