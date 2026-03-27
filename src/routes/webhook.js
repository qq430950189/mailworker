import { json } from '../lib/response.js';
import { saveDeliveryEvent } from '../lib/delivery-store.js';
import { httpError } from '../lib/errors.js';
import { logInfo } from '../lib/logger.js';
import { verifyWebhookRequest } from '../lib/webhook-security.js';

export async function handleWebhook(request, env, ctx, requestId, params = {}) {
  // 从路由参数或 URL 路径获取 provider
  const provider = params.provider;
  
  if (!provider) {
    throw httpError(400, 'invalid_webhook_provider', '缺少 webhook provider');
  }

  const rawBody = await request.text();
  await verifyWebhookRequest(request, env, provider, rawBody);

  let payload;
  try {
    payload = rawBody ? JSON.parse(rawBody) : {};
  } catch {
    throw httpError(400, 'invalid_json', 'Webhook JSON 格式错误');
  }

  const normalized = normalizeWebhookPayload(provider, payload);
  await saveDeliveryEvent(env, normalized);

  ctx.waitUntil(
    logInfo(env, {
      type: 'webhook_received',
      requestId,
      provider,
      payload: {
        provider: normalized.provider,
        messageId: normalized.messageId,
        requestId: normalized.requestId,
        status: normalized.status
      },
      ts: Date.now()
    })
  );

  return json({
    success: true,
    provider,
    message: 'webhook accepted'
  });
}

function normalizeWebhookPayload(provider, payload) {
  if (provider === 'resend') {
    return {
      provider: 'resend',
      messageId: payload?.data?.email_id || payload?.data?.id || crypto.randomUUID(),
      requestId: payload?.data?.email_id || '',
      status: payload?.type || 'unknown',
      to: payload?.data?.to?.[0] || '',
      subject: payload?.data?.subject || '',
      reason: payload?.data?.bounce?.reason || '',
      raw: payload
    };
  }

  if (provider === 'graph') {
    return {
      provider: 'graph',
      messageId: payload?.id || crypto.randomUUID(),
      requestId: payload?.clientState || '',
      status: payload?.changeType || 'unknown',
      to: payload?.resourceData?.toRecipients?.[0]?.emailAddress?.address || '',
      subject: payload?.resourceData?.subject || '',
      reason: payload?.resourceData?.error || '',
      raw: payload
    };
  }

  if (provider === 'smtp') {
    return {
      provider: 'smtp',
      messageId: payload?.messageId || crypto.randomUUID(),
      requestId: payload?.requestId || '',
      status: payload?.status || 'unknown',
      to: payload?.to || '',
      subject: payload?.subject || '',
      reason: payload?.reason || '',
      raw: payload
    };
  }

  // DSN (Delivery Status Notification) 处理
  // DSN 是 SMTP 服务器发送的投递状态通知
  if (provider === 'dsn') {
    return normalizeDsnPayload(payload);
  }

  return {
    provider,
    messageId: crypto.randomUUID(),
    requestId: '',
    status: 'unknown',
    to: '',
    subject: '',
    reason: '',
    raw: payload
  };
}

/**
 * 解析 DSN (Delivery Status Notification) 格式
 * DSN 是 RFC 3464 定义的多部分 MIME 消息
 */
function normalizeDsnPayload(payload) {
  // DSN 通常包含以下字段：
  // - Original-Message-ID: 原始邮件的 Message-ID
  // - Original-Recipient: 原始收件人
  // - Final-Recipient: 最终收件人
  // - Action: failed / delivered / delayed / relayed
  // - Status: DSN 状态码 (如 5.1.1 用户不存在)
  // - Diagnostic-Code: 详细的错误信息

  const action = payload?.action || payload?.Action || 'unknown';
  const status = payload?.status || payload?.Status || '';
  const originalMessageId = payload?.originalMessageId || payload?.['Original-Message-ID'] || '';
  const finalRecipient = payload?.finalRecipient || payload?.['Final-Recipient'] || '';
  const diagnosticCode = payload?.diagnosticCode || payload?.['Diagnostic-Code'] || '';
  const envelopeId = payload?.envelopeId || payload?.ENVID || '';

  // 映射 DSN action 到系统状态
  let normalizedStatus = 'unknown';
  switch (action.toLowerCase()) {
    case 'delivered':
      normalizedStatus = 'delivered';
      break;
    case 'failed':
      normalizedStatus = 'failed';
      break;
    case 'delayed':
      normalizedStatus = 'delayed';
      break;
    case 'relayed':
      normalizedStatus = 'relayed';
      break;
    default:
      normalizedStatus = action.toLowerCase();
  }

  // 解析状态码类别
  let statusCategory = 'unknown';
  if (status.startsWith('2.')) {
    statusCategory = 'success';
  } else if (status.startsWith('4.')) {
    statusCategory = 'temporary_failure';
  } else if (status.startsWith('5.')) {
    statusCategory = 'permanent_failure';
  }

  return {
    provider: 'dsn',
    messageId: originalMessageId || crypto.randomUUID(),
    requestId: envelopeId,
    status: normalizedStatus,
    statusCategory,
    statusCode: status,
    to: extractEmailAddress(finalRecipient),
    subject: `DSN: ${action}`,
    reason: diagnosticCode,
    raw: payload
  };
}

/**
 * 从 DSN 地址格式中提取邮箱地址
 * 例如: "rfc822;user@example.com" -> "user@example.com"
 */
function extractEmailAddress(dsnAddress) {
  if (!dsnAddress) return '';
  
  // DSN 地址格式: "type;address"
  const semicolonIndex = dsnAddress.indexOf(';');
  if (semicolonIndex !== -1) {
    return dsnAddress.substring(semicolonIndex + 1).trim();
  }
  
  return dsnAddress.trim();
}
