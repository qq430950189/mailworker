import { handleAdminPage, handleGetConfig, handleSaveConfig } from './routes/admin.js';
import { handleSend } from './routes/send.js';
import { handleStats } from './routes/stats.js';
import { handleDlqList, handleDlqReplay } from './routes/dlq.js';
import { handleWebhook } from './routes/webhook.js';
import { handleEvents } from './routes/events.js';
import { handleRawObject } from './routes/raw.js';
import { json } from './lib/response.js';
import { logInfo, logError } from './lib/logger.js';
import { handleDashboard } from './routes/dashboard.js';
import { handleAlerts } from './routes/alerts.js';
import { handleTestAlert } from './routes/alerts-test.js';
import { handleTestUserLog } from './routes/user-log-test.js';
import { handleIncidents } from './routes/incidents.js';
import { handleSmtpStatus } from './routes/smtp-status.js';
import { handleSmtpErrors, handleSmtpErrorsCleanup } from './routes/smtp-errors.js';
import { handleMetrics } from './routes/metrics.js';
import { 
  handleListBackups, 
  handleGetBackup, 
  handleCreateBackup, 
  handleRollbackConfig,
  handleCompareVersions,
  handleDeleteBackup
} from './routes/config-backup.js';
import { processMailJob } from './providers/index.js';
import { getConfigCached } from './lib/cache.js';
import { flushNotificationDigests } from './lib/notification-dispatcher.js';

/**
 * 路由表定义
 * 使用 Map 实现高效路由匹配，符合 Cloudflare Workers 最佳实践
 * 
 * 路由格式: { method: 'GET|POST|DELETE', path: '/path', handler: Function }
 */
const routes = [
  // Admin routes
  { method: 'GET', path: '/admin', handler: handleAdminPage },
  { method: 'GET', path: '/admin/config', handler: handleGetConfig },
  { method: 'POST', path: '/admin/config', handler: handleSaveConfig },
  { method: 'GET', path: '/admin/stats', handler: handleStats },
  { method: 'GET', path: '/admin/incidents', handler: handleIncidents },
  { method: 'POST', path: '/admin/user-logs/test', handler: handleTestUserLog },
  { method: 'POST', path: '/admin/alerts/test', handler: handleTestAlert },
  { method: 'GET', path: '/admin/alerts', handler: handleAlerts },
  { method: 'GET', path: '/admin/dashboard', handler: handleDashboard },
  { method: 'GET', path: '/admin/raw', handler: handleRawObject },
  { method: 'GET', path: '/admin/events', handler: handleEvents },
  { method: 'GET', path: '/admin/dlq', handler: handleDlqList },
  { method: 'POST', path: '/admin/dlq/replay', handler: handleDlqReplay },
  { method: 'GET', path: '/admin/smtp/status', handler: handleSmtpStatus },
  { method: 'GET', path: '/admin/smtp/errors', handler: handleSmtpErrors },
  { method: 'POST', path: '/admin/smtp/errors/cleanup', handler: handleSmtpErrorsCleanup },
  { method: 'GET', path: '/admin/metrics', handler: handleMetrics },
  
  // Config backup routes
  { method: 'GET', path: '/admin/config/backups', handler: handleListBackups },
  { method: 'POST', path: '/admin/config/backups', handler: handleCreateBackup },
  { method: 'POST', path: '/admin/config/backups/compare', handler: handleCompareVersions },
  
  // Dynamic routes (需要特殊处理的路由)
  // GET /admin/config/backups/:id
  // POST /admin/config/backups/:id/rollback
  // DELETE /admin/config/backups/:id
  
  // Public routes
  { method: 'POST', path: '/send', handler: handleSend },
  // POST /webhook/:provider
];

/**
 * 匹配路由
 * @param {string} method - HTTP 方法
 * @param {string} pathname - 请求路径
 * @returns {Object|null} 匹配的路由配置
 */
function matchRoute(method, pathname) {
  // 1. 精确匹配静态路由
  for (const route of routes) {
    if (route.method === method && route.path === pathname) {
      return route;
    }
  }
  
  // 2. 动态路由匹配
  // GET /admin/config/backups/:backupId
  if (method === 'GET' && pathname.startsWith('/admin/config/backups/')) {
    const parts = pathname.split('/');
    if (parts.length === 5 && !pathname.includes('/rollback')) {
      return { 
        method: 'GET', 
        path: '/admin/config/backups/:backupId', 
        handler: handleGetBackup,
        params: { backupId: parts[4] }
      };
    }
  }
  
  // POST /admin/config/backups/:backupId/rollback
  if (method === 'POST' && pathname.includes('/admin/config/backups/') && pathname.includes('/rollback')) {
    const match = pathname.match(/^\/admin\/config\/backups\/([^/]+)\/rollback$/);
    if (match) {
      return { 
        method: 'POST', 
        path: '/admin/config/backups/:backupId/rollback', 
        handler: handleRollbackConfig,
        params: { backupId: match[1] }
      };
    }
  }
  
  // DELETE /admin/config/backups/:backupId
  if (method === 'DELETE' && pathname.startsWith('/admin/config/backups/')) {
    const parts = pathname.split('/');
    if (parts.length === 5) {
      return { 
        method: 'DELETE', 
        path: '/admin/config/backups/:backupId', 
        handler: handleDeleteBackup,
        params: { backupId: parts[4] }
      };
    }
  }
  
  // POST /webhook/:provider
  if (method === 'POST' && pathname.startsWith('/webhook/')) {
    const provider = pathname.split('/')[2];
    if (provider) {
      return { 
        method: 'POST', 
        path: '/webhook/:provider', 
        handler: handleWebhook,
        params: { provider }
      };
    }
  }
  
  return null;
}

/**
 * 创建错误响应
 * @param {number} status - HTTP 状态码
 * @param {string} code - 错误代码
 * @param {string} message - 错误消息
 * @param {string} requestId - 请求 ID
 * @returns {Response}
 */
function errorResponse(status, code, message, requestId) {
  return json({
    success: false,
    requestId,
    error: code,
    message
  }, status);
}

/**
 * Cloudflare Workers 入口点
 * 
 * 参考: https://developers.cloudflare.com/workers/runtime-apis/handlers/fetch/
 * 
 * @param {Request} request - 传入的 HTTP 请求
 * @param {Object} env - 环境绑定（KV、D1、R2、Queue 等）
 * @param {ExecutionContext} ctx - 执行上下文，提供 waitUntil() 和 passThroughOnException()
 * @returns {Promise<Response>}
 */
export default {
  async fetch(request, env, ctx) {
    const requestId = crypto.randomUUID();
    const startedAt = Date.now();
    const url = new URL(request.url);
    const { pathname, method } = { 
      pathname: url.pathname, 
      method: request.method 
    };

    try {
      // 路由匹配
      const route = matchRoute(method, pathname);
      
      if (!route) {
        return errorResponse(404, 'not_found', '接口不存在', requestId);
      }

      // 执行处理函数
      let response;
      const handlerArgs = [request, env, ctx, requestId];
      
      // 为动态路由添加路径参数
      if (route.params) {
        handlerArgs.push(route.params);
      }
      
      response = await route.handler(...handlerArgs);

      // 异步记录访问日志
      ctx.waitUntil(
        logInfo(env, {
          type: 'access',
          requestId,
          method,
          path: pathname,
          status: response.status,
          costMs: Date.now() - startedAt,
          ts: Date.now()
        })
      );
      
      // 异步刷新通知摘要
      const config = await getConfigCached(env, ctx);
      ctx.waitUntil(flushNotificationDigests(env, config, ctx));
      
      return response;
      
    } catch (error) {
      const status = Number(error?.status) || 500;

      // 异步记录错误日志
      ctx.waitUntil(
        logError(env, {
          type: 'request_error',
          requestId,
          method: request.method,
          path: url.pathname,
          status,
          code: error?.code || 'internal_error',
          message: error?.message || 'unknown error',
          detail: error?.detail || '',
          stack: env.ENV === 'development' ? error?.stack || '' : '',
          ts: Date.now()
        })
      );

      return json({
        success: false,
        requestId,
        error: error?.code || 'internal_error',
        message: status >= 500 ? '服务内部错误' : error.message,
        detail: error?.detail || ''
      }, status);
    }
  },

  /**
   * Queue 消费者处理器
   * 
   * 参考: https://developers.cloudflare.com/workers/runtime-apis/bindings/queues/
   * 
   * @param {MessageBatch} batch - 消息批次
   * @param {Object} env - 环境绑定
   * @param {ExecutionContext} ctx - 执行上下文
   */
  async queue(batch, env, ctx) {
    const { saveDlqRecord } = await import('./lib/delivery-store.js');
    const MAX_RETRIES = 3;

    // 批量处理消息
    const results = await Promise.allSettled(
      batch.messages.map(async (message) => {
        const job = message.body;
        job.attempt = (job.attempt || 0) + 1;

        try {
          await processMailJob(job, env, ctx);
          message.ack();
          return { success: true, id: message.id };
        } catch (error) {
          // 记录处理错误
          await logError(env, {
            type: 'queue_job_error',
            requestId: job?.requestId || '',
            idempotencyKey: job?.idempotencyKey || '',
            attempt: job.attempt,
            code: error?.code || 'queue_job_error',
            message: error?.message || 'queue process failed',
            detail: error?.detail || '',
            ts: Date.now()
          });

          if (job.attempt >= MAX_RETRIES) {
            // 超过最大重试次数，进入死信队列
            try {
              await saveDlqRecord(env, {
                ...job,
                reason: 'Max retries exceeded: ' + (error?.message || 'Unknown error'),
                failedAt: Date.now()
              });
            } catch (dlqError) {
              // DLQ 写入失败，记录到控制台
              console.error('Failed to save to DLQ:', dlqError);
            }
            // 必须 ack，否则会一直在主队列死循环
            message.ack();
          } else {
            // 指数退避重试: 10秒, 40秒, 90秒...
            const delaySeconds = Math.min(10 * Math.pow(2, job.attempt - 1), 900);
            message.retry({ delaySeconds });
          }

          // 刷新通知摘要
          const config = await getConfigCached(env, ctx);
          await flushNotificationDigests(env, config, ctx);

          return { success: false, id: message.id, error: error?.message };
        }
      })
    );

    // 记录批量处理结果摘要
    const succeeded = results.filter(r => r.status === 'fulfilled' && r.value?.success).length;
    const failed = results.length - succeeded;
    
    if (failed > 0) {
      console.log(`Queue batch processed: ${succeeded} succeeded, ${failed} failed`);
    }
  }
};