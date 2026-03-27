import { getConfigCached } from './cache.js';
import { scheduleUserLogNotification } from './notification-dispatcher.js';
import { dispatchUserLogNow } from './notification-senders.js';

export async function logInfo(env, payload, ctx = null) {
  const event = { level: 'info', ...payload };
  console.log(JSON.stringify(event));
  dispatchLog(env, event, ctx);
}

export async function logError(env, payload, ctx = null) {
  const event = { level: 'error', ...payload };
  console.error(JSON.stringify(event));
  dispatchLog(env, event, ctx);
}

// 统一调度入口
function dispatchLog(env, event, ctx) {
  const runner = async () => {
    try {
      const config = await getConfigCached(env, ctx || { waitUntil() {} });

      // 并发执行（关键优化）
      await Promise.all([
        pushExternalLog(config, event),
        pushUserLog(config, env, ctx, event)
      ]);
    } catch (err) {
      // 不影响主流程，记录错误到控制台
      console.error('Logger error:', err?.message || err);
    }
  };

  // 不阻塞主流程
  if (ctx?.waitUntil) {
    ctx.waitUntil(runner());
  } else {
    // 没有 ctx 时，仍需捕获 Promise rejection
    // 使用 void 操作符表示有意忽略返回值，同时 catch 确保错误被处理
    runner().catch(err => console.error('Logger unhandled:', err?.message || err));
  }
}

// 外部日志推送
async function pushExternalLog(config, event) {
  try {
    const lp = config?.logpush;
    if (!lp?.enabled || !lp?.endpoint) return;

    const sampleRate = Number(lp.sampleRate || 1);
    if (sampleRate > 1) {
      if (Math.floor(Math.random() * sampleRate) !== 0) return;
    }

    await fetch(lp.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(lp.apiKey ? { Authorization: `Bearer ${lp.apiKey}` } : {})
      },
      body: JSON.stringify({
        source: 'mail-worker',
        ts: Date.now(),
        event
      })
    }).catch(() => null);
  } catch {
    // 日志推送失败不应影响主流程
  }
}

// 用户通知
async function pushUserLog(config, env, ctx, event) {
  try {
    const scheduling = await scheduleUserLogNotification(env, config, event);

    if (scheduling?.immediate) {
      await dispatchUserLogNow(env, config, ctx, event);
    }
  } catch {
    // 用户通知失败不应影响主流程
  }
}
