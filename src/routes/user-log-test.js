import { authenticateAdmin } from '../lib/auth.js';
import { json } from '../lib/response.js';
import { httpError } from '../lib/errors.js';
import { getConfigCached } from '../lib/cache.js';
import { scheduleUserLogNotification } from '../lib/notification-dispatcher.js';
import { dispatchUserLogNow } from '../lib/notification-senders.js';

export async function handleTestUserLog(request, env, ctx) {
  authenticateAdmin(request, env);

  let body = {};
  try {
    body = await request.json();
  } catch {
    // 允许空 body
  }

  const config = await getConfigCached(env, ctx);

  if (!config?.userLogDelivery?.enabled) {
    throw httpError(400, 'user_log_delivery_disabled', '当前未启用用户日志推送');
  }

  const logEvent = {
    level: String(body?.level || 'info'),
    type: String(body?.type || 'manual_test'),
    message: String(body?.message || '这是一条手动触发的用户日志推送测试消息。'),
    ts: Date.now(),
    meta: body?.meta && typeof body.meta === 'object' ? body.meta : {
      source: 'admin_test',
      currentTime: '2026-03-19T16:58:09.385705'
    }
  };

  const scheduling = await scheduleUserLogNotification(env, config, logEvent);

  if (scheduling?.immediate) {
    await dispatchUserLogNow(env, config, ctx, logEvent);
  }

  return json({
    success: true,
    message: scheduling?.immediate
      ? '测试用户日志已立即发送'
      : '测试用户日志已进入汇总队列',
    event: logEvent,
    scheduling: scheduling || null
  });
}
