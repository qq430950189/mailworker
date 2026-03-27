/**
 * SMTP 错误查询路由
 * 
 * GET /admin/smtp/errors - 查询 SMTP 错误日志
 */

import { authenticateAdmin } from '../lib/auth.js';
import { json } from '../lib/response.js';
import { querySmtpErrors, cleanupOldErrorLogs } from '../lib/smtp-error-log.js';

/**
 * 获取 SMTP 错误日志
 * GET /admin/smtp/errors?smtpId=xxx&period=24h&errorType=xxx&limit=100
 */
export async function handleSmtpErrors(request, env, ctx) {
  authenticateAdmin(request, env);
  
  const url = new URL(request.url);
  const options = {
    smtpId: url.searchParams.get('smtpId') || undefined,
    period: url.searchParams.get('period') || '24h',
    errorType: url.searchParams.get('errorType') || undefined,
    severity: url.searchParams.get('severity') || undefined,
    limit: parseInt(url.searchParams.get('limit') || '100', 10),
    offset: parseInt(url.searchParams.get('offset') || '0', 10)
  };
  
  const result = await querySmtpErrors(env, options);
  
  return json({
    success: result.success,
    data: {
      smtpId: options.smtpId,
      period: options.period,
      summary: result.summary,
      items: result.items,
      pagination: result.pagination
    },
    timestamp: Date.now()
  });
}

/**
 * 清理过期错误日志
 * POST /admin/smtp/errors/cleanup
 */
export async function handleSmtpErrorsCleanup(request, env, ctx) {
  authenticateAdmin(request, env);
  
  const body = await request.json().catch(() => ({}));
  const daysToKeep = body.daysToKeep || 30;
  
  const result = await cleanupOldErrorLogs(env, daysToKeep);
  
  return json({
    success: result.success,
    message: result.success 
      ? `已清理 ${result.deleted} 条过期错误日志` 
      : `清理失败: ${result.error}`,
    timestamp: Date.now()
  });
}
