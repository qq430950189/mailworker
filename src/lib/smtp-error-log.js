/**
 * SMTP 错误日志模块
 * 
 * 用于持久化存储 SMTP 错误记录，支持：
 * 1. 监控面板展示错误历史
 * 2. 风险评分计算
 * 3. 错误分类统计
 */

import { generateId } from './utils.js';

/**
 * 错误类型分类
 */
const ERROR_TYPES = {
  // 认证错误
  'auth_failed': 'auth',
  'invalid_credentials': 'auth',
  'login_failed': 'auth',
  'authentication_failed': 'auth',
  
  // 连接错误
  'connection_failed': 'connect',
  'connection_refused': 'connect',
  'connection_timeout': 'connect',
  'socket_error': 'connect',
  
  // 超时错误
  'timeout': 'timeout',
  'read_timeout': 'timeout',
  'write_timeout': 'timeout',
  'smtp_timeout': 'timeout',
  
  // 策略错误
  'rate_limit_exceeded': 'policy',
  'daily_limit_exceeded': 'policy',
  'hour_limit_exceeded': 'policy',
  'minute_limit_exceeded': 'policy',
  'rejected_by_policy': 'policy',
  'spam_detected': 'policy',
  
  // 内容错误
  'high_risk_content': 'content_blocked',
  'content_blocked': 'content_blocked',
  'invalid_recipient': 'content_blocked',
  
  // 其他
  'unknown': 'unknown'
};

/**
 * 发送阶段分类
 */
const ERROR_PHASES = {
  'auth': 'auth',
  'connect': 'connect',
  'send': 'send',
  'unknown': 'unknown'
};

/**
 * 严重程度分类
 */
function classifySeverity(errorType, errorMessage) {
  // 认证失败 - 严重
  if (errorType === 'auth') return 'high';
  
  // 连接失败 - 中等
  if (errorType === 'connect') return 'medium';
  
  // 超时 - 中等
  if (errorType === 'timeout') return 'medium';
  
  // 策略限制 - 低
  if (errorType === 'policy') return 'low';
  
  // 内容被拦截 - 中等
  if (errorType === 'content_blocked') return 'medium';
  
  // 根据错误消息判断
  const msg = (errorMessage || '').toLowerCase();
  if (msg.includes('critical') || msg.includes('fatal')) return 'critical';
  if (msg.includes('error')) return 'high';
  if (msg.includes('warning')) return 'medium';
  
  return 'low';
}

/**
 * 根据错误信息推断错误类型
 */
function inferErrorType(errorCode, errorMessage) {
  // 先尝试直接匹配
  if (ERROR_TYPES[errorCode]) {
    return ERROR_TYPES[errorCode];
  }
  
  // 根据错误消息推断
  const msg = (errorMessage || '').toLowerCase();
  
  if (msg.includes('auth') || msg.includes('login') || msg.includes('credential')) {
    return 'auth';
  }
  if (msg.includes('connect') || msg.includes('socket') || msg.includes('refused')) {
    return 'connect';
  }
  if (msg.includes('timeout') || msg.includes('timed out')) {
    return 'timeout';
  }
  if (msg.includes('limit') || msg.includes('rate') || msg.includes('policy') || msg.includes('spam')) {
    return 'policy';
  }
  if (msg.includes('content') || msg.includes('risk') || msg.includes('blocked')) {
    return 'content_blocked';
  }
  
  return 'unknown';
}

/**
 * 记录 SMTP 错误到 D1
 * 
 * @param {Object} env - 环境变量
 * @param {string} smtpId - SMTP 标识
 * @param {string} smtpName - SMTP 名称
 * @param {string} requestId - 请求 ID
 * @param {string} toEmail - 收件人邮箱
 * @param {string} errorCode - 错误代码
 * @param {string} errorMessage - 错误消息
 * @param {Object} options - 额外选项
 */
export async function logSmtpError(env, smtpId, smtpName, requestId, toEmail, errorCode, errorMessage, options = {}) {
  const errorType = options.errorType || inferErrorType(errorCode, errorMessage);
  const phase = options.phase || 'unknown';
  const severity = options.severity || classifySeverity(errorType, errorMessage);
  const breakerImpact = options.breakerImpact ? 1 : 0;
  const retryable = options.retryable ? 1 : 0;
  
  const errorId = generateId('err');
  const createdAt = Date.now();
  
  const errorDetail = JSON.stringify({
    rawMessage: errorMessage,
    smtpHost: options.smtpHost,
    smtpPort: options.smtpPort,
    smtpUser: options.smtpUser,
    stack: options.stack,
    context: options.context
  });
  
  try {
    await env.MAIL_DB.prepare(`
      INSERT INTO smtp_error_logs (
        error_id, smtp_id, smtp_name, request_id, to_email,
        error_code, error_type, error_message, error_detail,
        phase, severity, breaker_impact, retryable, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      errorId, smtpId, smtpName, requestId, toEmail,
      errorCode, errorType, (errorMessage || '').substring(0, 500), errorDetail,
      phase, severity, breakerImpact, retryable, createdAt
    ).run();
    
    return { errorId, errorType, severity };
  } catch (e) {
    // 记录失败不影响主流程，只打印日志
    console.error('Failed to log SMTP error to D1:', e);
    return { errorId: null, error: e.message };
  }
}

/**
 * 查询 SMTP 错误日志
 * 
 * @param {Object} env - 环境变量
 * @param {Object} options - 查询选项
 * @returns {Object} 错误日志列表和统计
 */
export async function querySmtpErrors(env, options = {}) {
  const {
    smtpId,
    period = '24h',  // 1h, 6h, 24h, 7d
    errorType,
    severity,
    limit = 100,
    offset = 0
  } = options;
  
  // 计算时间范围
  const now = Date.now();
  const periodMs = {
    '1h': 3600000,
    '6h': 21600000,
    '24h': 86400000,
    '7d': 604800000
  };
  const startTime = now - (periodMs[period] || periodMs['24h']);
  
  // 构建查询
  let sql = `SELECT * FROM smtp_error_logs WHERE created_at >= ?`;
  const params = [startTime];
  
  if (smtpId) {
    sql += ` AND smtp_id = ?`;
    params.push(smtpId);
  }
  
  if (errorType) {
    sql += ` AND error_type = ?`;
    params.push(errorType);
  }
  
  if (severity) {
    sql += ` AND severity = ?`;
    params.push(severity);
  }
  
  sql += ` ORDER BY created_at DESC LIMIT ? OFFSET ?`;
  params.push(limit, offset);
  
  try {
    const result = await env.MAIL_DB.prepare(sql).bind(...params).all();
    
    // 统计摘要
    const summarySql = `
      SELECT 
        COUNT(*) as total,
        SUM(CASE WHEN error_type = 'auth' THEN 1 ELSE 0 END) as auth_errors,
        SUM(CASE WHEN error_type = 'connect' THEN 1 ELSE 0 END) as connect_errors,
        SUM(CASE WHEN error_type = 'timeout' THEN 1 ELSE 0 END) as timeout_errors,
        SUM(CASE WHEN error_type = 'policy' THEN 1 ELSE 0 END) as policy_errors,
        SUM(CASE WHEN error_type = 'content_blocked' THEN 1 ELSE 0 END) as content_blocked
      FROM smtp_error_logs 
      WHERE created_at >= ?
      ${smtpId ? ' AND smtp_id = ?' : ''}
    `;
    
    const summaryParams = [startTime];
    if (smtpId) summaryParams.push(smtpId);
    
    const summaryResult = await env.MAIL_DB.prepare(summarySql).bind(...summaryParams).first();
    
    return {
      success: true,
      smtpId,
      period,
      summary: {
        totalErrors: summaryResult?.total || 0,
        authErrors: summaryResult?.auth_errors || 0,
        connectErrors: summaryResult?.connect_errors || 0,
        timeoutErrors: summaryResult?.timeout_errors || 0,
        policyErrors: summaryResult?.policy_errors || 0,
        contentBlocked: summaryResult?.content_blocked || 0
      },
      items: result.results || [],
      pagination: {
        limit,
        offset,
        total: summaryResult?.total || 0
      }
    };
  } catch (e) {
    console.error('Failed to query SMTP errors:', e);
    return {
      success: false,
      error: e.message,
      items: [],
      summary: {}
    };
  }
}

/**
 * 获取 SMTP 错误统计（用于健康度计算）
 */
export async function getSmtpErrorStats(env, smtpId, hours = 24) {
  const startTime = Date.now() - hours * 3600000;
  
  try {
    const result = await env.MAIL_DB.prepare(`
      SELECT 
        COUNT(*) as total,
        SUM(CASE WHEN error_type = 'auth' THEN 1 ELSE 0 END) as auth_errors,
        SUM(CASE WHEN error_type = 'connect' THEN 1 ELSE 0 END) as connect_errors,
        SUM(CASE WHEN error_type = 'timeout' THEN 1 ELSE 0 END) as timeout_errors,
        SUM(CASE WHEN severity = 'high' THEN 1 ELSE 0 END) as high_severity,
        SUM(CASE WHEN breaker_impact = 1 THEN 1 ELSE 0 END) as breaker_triggers
      FROM smtp_error_logs 
      WHERE smtp_id = ? AND created_at >= ?
    `).bind(smtpId, startTime).first();
    
    return {
      total: result?.total || 0,
      authErrors: result?.auth_errors || 0,
      connectErrors: result?.connect_errors || 0,
      timeoutErrors: result?.timeout_errors || 0,
      highSeverity: result?.high_severity || 0,
      breakerTriggers: result?.breaker_triggers || 0
    };
  } catch (e) {
    console.error('Failed to get SMTP error stats:', e);
    return {
      total: 0,
      authErrors: 0,
      connectErrors: 0,
      timeoutErrors: 0,
      highSeverity: 0,
      breakerTriggers: 0
    };
  }
}

/**
 * 清理过期错误日志（保留最近30天）
 */
export async function cleanupOldErrorLogs(env, daysToKeep = 30) {
  const cutoffTime = Date.now() - daysToKeep * 86400000;
  
  try {
    const result = await env.MAIL_DB.prepare(`
      DELETE FROM smtp_error_logs WHERE created_at < ?
    `).bind(cutoffTime).run();
    
    return {
      success: true,
      deleted: result.meta?.changes || 0
    };
  } catch (e) {
    console.error('Failed to cleanup error logs:', e);
    return {
      success: false,
      error: e.message
    };
  }
}
