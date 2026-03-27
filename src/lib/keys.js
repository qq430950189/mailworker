/**
 * 统一的 KV Key 构造器
 * 
 * 用于生成所有 KV 存储的键名，确保：
 * 1. 键名一致性
 * 2. 不同资源类型之间的隔离
 * 3. 避免 KV key 串扰
 */

// ========================================
// 熔断器相关键
// ========================================

/**
 * SMTP 熔断器状态键
 */
export function smtpBreakerKey(smtpId) {
  return `breaker:smtp:${smtpId}`;
}

/**
 * Provider 熔断器状态键（用于 Resend/Graph）
 */
export function providerBreakerKey(providerName) {
  return `breaker:provider:${providerName}`;
}

// ========================================
// 限流相关键
// ========================================

/**
 * SMTP 分钟级发送计数键
 * @param {string} smtpId - SMTP 标识
 * @param {number} minuteBucket - 分钟桶 (Math.floor(Date.now() / 60000))
 */
export function smtpMinuteRateKey(smtpId, minuteBucket) {
  return `rate:smtp:${smtpId}:minute:${minuteBucket}`;
}

/**
 * SMTP 小时级发送计数键
 * @param {string} smtpId - SMTP 标识
 * @param {number} hourBucket - 小时桶 (Math.floor(Date.now() / 3600000))
 */
export function smtpHourRateKey(smtpId, hourBucket) {
  return `rate:smtp:${smtpId}:hour:${hourBucket}`;
}

/**
 * SMTP 日发送计数键
 * @param {string} smtpId - SMTP 标识
 * @param {string} day - 日期字符串 (YYYY-MM-DD)
 */
export function smtpDayRateKey(smtpId, day) {
  return `rate:smtp:${smtpId}:day:${day}`;
}

/**
 * SMTP 最后发送时间键
 */
export function smtpLastSentKey(smtpId) {
  return `rate:smtp:${smtpId}:lastSent`;
}

// ========================================
// 域名限流相关键
// ========================================

/**
 * 收件域分钟级发送计数键
 */
export function domainMinuteRateKey(domain, minuteBucket) {
  return `domain-rate:${domain}:minute:${minuteBucket}`;
}

/**
 * 收件域小时级发送计数键
 */
export function domainHourRateKey(domain, hourBucket) {
  return `domain-rate:${domain}:hour:${hourBucket}`;
}

// ========================================
// 信誉与预热相关键
// ========================================

/**
 * SMTP 信誉评分键
 */
export function reputationKey(smtpId) {
  return `reputation:smtp:${smtpId}`;
}

/**
 * SMTP 预热状态键
 */
export function warmupKey(smtpId) {
  return `warmup:smtp:${smtpId}`;
}

// ========================================
// 统计相关键
// ========================================

/**
 * SMTP 每日统计键（用于配额检查）
 */
export function smtpDailyStatKey(smtpId, day) {
  return `stats:smtp:${smtpId}:${day}`;
}

/**
 * 全局统计键
 */
export function globalStatKey(type, period) {
  return `stats:global:${type}:${period}`;
}

// ========================================
// 配置相关键
// ========================================

/**
 * 配置缓存键
 */
export function configCacheKey() {
  return 'config:cached';
}

/**
 * 配置备份键
 * @param {number} timestamp - 备份时间戳
 */
export function configBackupKey(timestamp) {
  return `config:backup:${timestamp}`;
}

/**
 * 配置版本键
 */
export function configVersionKey() {
  return 'config:version';
}

// ========================================
// 幂等性相关键
// ========================================

/**
 * 幂等性键
 */
export function idempotencyKey(idempotencyKeyValue) {
  return `idempotency:${idempotencyKeyValue}`;
}

/**
 * 请求 ID 到幂等性键的映射
 */
export function requestIdToIdempotencyKey(requestId) {
  return `req:idemp:${requestId}`;
}

// ========================================
// 错误统计相关键（用于健康度计算）
// ========================================

/**
 * SMTP 错误计数键（按分钟桶）
 */
export function smtpErrorMinuteKey(smtpId, minuteBucket) {
  return `errors:smtp:${smtpId}:minute:${minuteBucket}`;
}

/**
 * SMTP 错误计数键（按小时桶）
 */
export function smtpErrorHourKey(smtpId, hourBucket) {
  return `errors:smtp:${smtpId}:hour:${hourBucket}`;
}

/**
 * SMTP 错误详情键（用于存储最近的错误类型）
 */
export function smtpLastErrorKey(smtpId) {
  return `errors:smtp:${smtpId}:last`;
}

/**
 * SMTP 健康度快照键
 */
export function smtpHealthSnapshotKey(smtpId) {
  return `health:smtp:${smtpId}`;
}

/**
 * SMTP 成功计数键（按分钟桶，用于计算成功率）
 */
export function smtpSuccessMinuteKey(smtpId, minuteBucket) {
  return `success:smtp:${smtpId}:minute:${minuteBucket}`;
}

/**
 * SMTP 平均延迟键
 */
export function smtpLatencyKey(smtpId) {
  return `latency:smtp:${smtpId}`;
}

// ========================================
// 其他辅助函数
// ========================================

/**
 * 获取当前分钟桶
 */
export function getCurrentMinuteBucket() {
  return Math.floor(Date.now() / 60000);
}

/**
 * 获取当前小时桶
 */
export function getCurrentHourBucket() {
  return Math.floor(Date.now() / 3600000);
}

/**
 * 解析键名中的 SMTP ID
 * @param {string} key - KV 键名
 * @returns {string|null} SMTP ID 或 null
 */
export function parseSmtpIdFromKey(key) {
  const match = key.match(/:(smtp:[^:]+):/);
  return match ? match[1] : null;
}

// ========================================
// 告警与通知相关键
// ========================================

/**
 * 告警冷却键（防止同一告警频繁触发）
 * @param {string} alertType - 告警类型
 * @param {string} entityId - 实体标识（如 provider 名称、smtpId 或 'global'）
 */
export function alertCooldownKey(alertType, entityId = 'global') {
  return `alert:cooldown:${alertType}:${entityId}`;
}

/**
 * 告警去重键（用于标识同一告警）
 * @param {string} alertType - 告警类型
 * @param {string} entityId - 实体标识
 */
export function alertDedupeKey(alertType, entityId = 'global') {
  return `alert:dedupe:${alertType}:${entityId}`;
}

/**
 * 通知分组键（用于批量通知）
 * @param {string} category - 分类
 * @param {string} eventType - 事件类型
 * @param {string} dedupeGroup - 去重组
 */
export function notificationGroupKey(category, eventType, dedupeGroup) {
  return `notify:group:${category}:${eventType}:${dedupeGroup}`;
}
