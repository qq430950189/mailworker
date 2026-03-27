import { authenticateAdmin } from '../lib/auth.js';
import { json } from '../lib/response.js';
import { d1All, d1First } from '../lib/d1.js';
import { getConfigCached } from '../lib/cache.js';
import { getSmtpsStatus } from '../providers/smtp.js';
import { getBreakerState } from '../lib/circuit-breaker.js';

/**
 * GET /admin/metrics
 * 
 * 获取系统化监控指标，包括：
 * - 发送成功率时间序列
 * - Provider 维度统计
 * - 平均发送延迟
 * - 队列积压深度
 * - 错误码分布
 * - 重试命中率
 * - 幂等拦截次数
 */
export async function handleMetrics(request, env, ctx) {
  authenticateAdmin(request, env);
  
  const url = new URL(request.url);
  const period = url.searchParams.get('period') || '1h'; // 1h, 6h, 24h, 7d
  
  const periodMs = getPeriodMs(period);
  const now = Date.now();
  const since = now - periodMs;
  
  const config = await getConfigCached(env, ctx);
  
  // 并行获取所有指标
  const [
    deliveryStats,
    providerStats,
    errorDistribution,
    retryStats,
    idempotencyStats,
    smtpStatus,
    breakerStates
  ] = await Promise.all([
    getDeliveryStats(env, since),
    getProviderStats(env, since),
    getErrorDistribution(env, since),
    getRetryStats(env, since),
    getIdempotencyStats(env, since),
    getSmtpsStatus(env, config),
    getBreakerStatesForProviders(env)
  ]);
  
  // 计算综合指标
  const totalSent = deliveryStats.sent + deliveryStats.delivered;
  const totalAttempted = totalSent + deliveryStats.failed + deliveryStats.bounced;
  const successRate = totalAttempted > 0 ? (totalSent / totalAttempted * 100).toFixed(2) : 0;
  
  return json({
    period,
    since,
    timestamp: now,
    
    // 核心指标
    summary: {
      totalSent,
      totalAttempted,
      successRate: Number(successRate),
      avgAttempts: retryStats.avgAttempts,
      idempotencyHits: idempotencyStats.hits
    },
    
    // 投递状态分布
    delivery: deliveryStats,
    
    // Provider 维度统计
    providers: providerStats,
    
    // 错误码分布
    errors: errorDistribution,
    
    // 重试统计
    retries: retryStats,
    
    // 幂等性统计
    idempotency: idempotencyStats,
    
    // SMTP 服务器状态
    smtpServers: smtpStatus,
    
    // 熔断器状态
    circuitBreakers: breakerStates,
    
    // 时间序列数据（按小时聚合）
    timeSeries: await getTimeSeriesData(env, since)
  });
}

/**
 * 获取投递统计
 */
async function getDeliveryStats(env, since) {
  const rows = await d1All(
    env.MAIL_DB,
    `SELECT status, COUNT(*) as count
     FROM delivery_events
     WHERE created_at >= ?
     GROUP BY status`,
    [since]
  );
  
  const result = {
    sent: 0,
    delivered: 0,
    failed: 0,
    bounced: 0,
    complained: 0,
    deferred: 0,
    unknown: 0
  };
  
  for (const row of rows) {
    const status = row.status || 'unknown';
    if (result.hasOwnProperty(status)) {
      result[status] = Number(row.count);
    } else {
      result.unknown += Number(row.count);
    }
  }
  
  return result;
}

/**
 * 获取 Provider 维度统计
 */
async function getProviderStats(env, since) {
  const rows = await d1All(
    env.MAIL_DB,
    `SELECT 
       provider,
       COUNT(*) as total,
       SUM(CASE WHEN status IN ('sent', 'delivered') THEN 1 ELSE 0 END) as success,
       SUM(CASE WHEN status IN ('failed', 'bounced') THEN 1 ELSE 0 END) as failure,
       AVG(CASE WHEN status IN ('sent', 'delivered') THEN 1 ELSE 0 END) * 100 as success_rate
     FROM delivery_events
     WHERE created_at >= ?
     GROUP BY provider`,
    [since]
  );
  
  return rows.map(row => ({
    provider: row.provider || 'unknown',
    total: Number(row.total),
    success: Number(row.success),
    failure: Number(row.failure),
    successRate: Number(Number(row.success_rate || 0).toFixed(2))
  }));
}

/**
 * 获取错误码分布
 */
async function getErrorDistribution(env, since) {
  // 从 delivery_events 中提取失败原因
  const rows = await d1All(
    env.MAIL_DB,
    `SELECT reason_short as reason, COUNT(*) as count
     FROM delivery_events
     WHERE created_at >= ? AND status IN ('failed', 'bounced')
     GROUP BY reason_short
     ORDER BY count DESC
     LIMIT 20`,
    [since]
  );
  
  return rows.map(row => ({
    reason: row.reason || 'unknown',
    count: Number(row.count)
  }));
}

/**
 * 获取重试统计
 */
async function getRetryStats(env, since) {
  // 计算平均尝试次数
  const row = await d1First(
    env.MAIL_DB,
    `SELECT 
       COUNT(DISTINCT request_id) as unique_requests,
       COUNT(*) as total_attempts
     FROM delivery_events
     WHERE created_at >= ?`,
    [since]
  );
  
  const uniqueRequests = Number(row?.unique_requests || 0);
  const totalAttempts = Number(row?.total_attempts || 0);
  const avgAttempts = uniqueRequests > 0 ? (totalAttempts / uniqueRequests).toFixed(2) : 0;
  
  // 统计多次尝试的请求数
  const retryRow = await d1First(
    env.MAIL_DB,
    `SELECT COUNT(*) as count
     FROM (
       SELECT request_id
       FROM delivery_events
       WHERE created_at >= ?
       GROUP BY request_id
       HAVING COUNT(*) > 1
     )`,
    [since]
  );
  
  return {
    uniqueRequests,
    totalAttempts,
    avgAttempts: Number(avgAttempts),
    retriedRequests: Number(retryRow?.count || 0)
  };
}

/**
 * 获取幂等性统计
 */
async function getIdempotencyStats(env, since) {
  // 从 KV 中获取幂等键命中统计（如果有记录）
  // 这里简化处理，从 messages 表中统计重复请求
  
  const row = await d1First(
    env.MAIL_DB,
    `SELECT COUNT(DISTINCT idempotency_key) as unique_keys, COUNT(*) as total
     FROM messages
     WHERE created_at >= ? AND idempotency_key IS NOT NULL AND idempotency_key != ''`,
    [since]
  );
  
  const uniqueKeys = Number(row?.unique_keys || 0);
  const total = Number(row?.total || 0);
  
  return {
    uniqueKeys,
    total,
    hits: total - uniqueKeys // 重复请求数
  };
}

/**
 * 获取所有 Provider 的熔断器状态
 */
async function getBreakerStatesForProviders(env) {
  const providers = ['resend', 'graph'];
  const states = {};
  
  for (const provider of providers) {
    states[provider] = await getBreakerState(env, provider);
  }
  
  return states;
}

/**
 * 获取时间序列数据
 */
async function getTimeSeriesData(env, since) {
  // 按小时聚合
  const rows = await d1All(
    env.MAIL_DB,
    `SELECT 
       CAST(created_at / 3600000 AS INTEGER) as hour_bucket,
       status,
       COUNT(*) as count
     FROM delivery_events
     WHERE created_at >= ?
     GROUP BY hour_bucket, status
     ORDER BY hour_bucket ASC`,
    [since]
  );
  
  // 转换为时间序列格式
  const buckets = new Map();
  
  for (const row of rows) {
    const bucket = row.hour_bucket;
    if (!buckets.has(bucket)) {
      buckets.set(bucket, {
        timestamp: bucket * 3600000,
        sent: 0,
        failed: 0,
        bounced: 0
      });
    }
    
    const data = buckets.get(bucket);
    const status = row.status;
    if (status === 'sent' || status === 'delivered') {
      data.sent += Number(row.count);
    } else if (status === 'failed') {
      data.failed += Number(row.count);
    } else if (status === 'bounced') {
      data.bounced += Number(row.count);
    }
  }
  
  return Array.from(buckets.values());
}

/**
 * 将时间周期转换为毫秒
 */
function getPeriodMs(period) {
  const periods = {
    '1h': 1 * 60 * 60 * 1000,
    '6h': 6 * 60 * 60 * 1000,
    '24h': 24 * 60 * 60 * 1000,
    '7d': 7 * 24 * 60 * 60 * 1000
  };
  return periods[period] || periods['1h'];
}
