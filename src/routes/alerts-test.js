import { authenticateAdmin } from '../lib/auth.js';
import { json } from '../lib/response.js';
import { httpError } from '../lib/errors.js';
import { getConfigCached } from '../lib/cache.js';
import { sendTestAlert } from '../lib/alerts.js';

export async function handleTestAlert(request, env, ctx) {
  authenticateAdmin(request, env);

  let body = {};
  try {
    body = await request.json();
  } catch {
    // 允许空 body
  }

  const config = await getConfigCached(env, ctx);

  if (!config?.alerts?.enabled) {
    throw httpError(400, 'alerts_disabled', '当前未启用告警功能');
  }

  const alert = await sendTestAlert(env, ctx, config, {
    severity: String(body?.severity || 'info'),
    title: String(body?.title || '测试告警'),
    message: String(body?.message || '这是一条手动触发的测试告警，用于验证通知通道是否正常。'),
    payload: body?.payload && typeof body.payload === 'object' ? body.payload : {}
  });

  return json({
    success: true,
    message: '测试告警已触发',
    alert
  });
}
