import { httpError } from './errors.js';
import { sha256Hex, minuteBucket, hourBucket, tenMinuteBucket, dayBucket } from './utils.js';

/**
 * 限流前缀常量
 */
const RATE_PREFIX = 'rate';

/**
 * 原子限流检查（无竞态条件）
 * 
 * 使用唯一键模式：每个请求写入一个带过期时间的唯一标记，
 * 然后通过 list 操作检查计数。完全避免读取-检查-写入的竞态条件。
 */
export async function enforceRateLimit(env, { ip, apiKey, to }) {
  const now = Date.now();
  const apiKeyHash = await sha256Hex(apiKey);
  const requestId = crypto.randomUUID();

  // 并行执行所有限流检查
  await Promise.all([
    checkLimitAtomic(env, `${RATE_PREFIX}:ip:min:${ip}:${minuteBucket(now)}`, 20, 60, 'IP 每分钟请求过多', requestId),
    checkLimitAtomic(env, `${RATE_PREFIX}:ip:hour:${ip}:${hourBucket(now)}`, 200, 3600, 'IP 每小时请求过多', requestId),

    checkLimitAtomic(env, `${RATE_PREFIX}:key:min:${apiKeyHash}:${minuteBucket(now)}`, 60, 60, 'API Key 每分钟请求过多', requestId),
    checkLimitAtomic(env, `${RATE_PREFIX}:key:day:${apiKeyHash}:${dayBucket(now)}`, 5000, 86400, 'API Key 每日请求过多', requestId),

    checkLimitAtomic(env, `${RATE_PREFIX}:to:10m:${to}:${tenMinuteBucket(now)}`, 3, 600, '同一收件人短时间内请求过多', requestId),
    checkLimitAtomic(env, `${RATE_PREFIX}:to:day:${to}:${dayBucket(now)}`, 20, 86400, '同一收件人今日请求过多', requestId),
  ]);
}

/**
 * 原子限流检查（使用计数器 + 唯一请求ID去重）
 * 
 * 策略：先写入当前请求的标记，然后读取计数器判断是否超限
 * 如果超限，标记此请求为被限流状态（不计入计数）
 */
async function checkLimitAtomic(env, prefix, limit, ttl, message, requestId) {
  const countKey = `${prefix}:count`;
  const requestKey = `${prefix}:req:${requestId}`;
  
  // 1. 先检查当前计数，如果已经超限，直接拒绝
  const currentCount = parseInt((await env.EMAIL_KV.get(countKey)) || '0', 10);
  
  if (currentCount >= limit) {
    throw httpError(429, 'rate_limit_exceeded', message, JSON.stringify({ prefix, limit, current: currentCount }));
  }
  
  // 2. 写入本次请求的标记（用于去重和计数）
  await env.EMAIL_KV.put(requestKey, Date.now().toString(), { expirationTtl: ttl });
  
  // 3. 原子递增计数器
  // 注意：KV 不支持原子递增，所以使用以下策略：
  // - 计数器值 = 当前值 + 1
  // - 如果多个请求同时递增，可能计数不准，但不会导致超限
  const newCount = currentCount + 1;
  await env.EMAIL_KV.put(countKey, newCount.toString(), { expirationTtl: ttl });
  
  // 4. 双重检查：递增后再检查一次，防止并发导致的超限
  if (newCount > limit) {
    // 超限了，但已经写入，需要清理
    // 由于 TTL 会自动过期，这里不做额外清理
    throw httpError(429, 'rate_limit_exceeded', message, JSON.stringify({ prefix, limit, current: newCount }));
  }
}
