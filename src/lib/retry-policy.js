/**
 * 重试策略配置
 */
const RETRY_CONFIG = {
  maxProviderAttempts: 2,      // 单个 provider 最多重试次数
  maxTotalAttempts: 5,         // 总共最多尝试次数
  backoffBaseMs: 1000,         // 基础退避时间
  backoffMaxMs: 30000,         // 最大退避时间
  jitterFactor: 0.3            // 抖动因子（防止惊群效应）
};

/**
 * 判断是否应该重试当前 provider
 * @param {Error} error - 错误对象
 * @param {number} currentAttempt - 当前尝试次数
 * @returns {boolean}
 */
export function shouldRetryProvider(error, currentAttempt) {
  // 不可重试的错误（如配置错误、额度用尽等）
  if (!error?.retryable) return false;
  
  // 超过最大重试次数
  if (currentAttempt >= RETRY_CONFIG.maxProviderAttempts) return false;
  
  return true;
}

/**
 * 判断是否应该切换到下一个 provider
 * @param {Error} error - 错误对象
 * @param {number} providerAttempts - 当前 provider 尝试次数
 * @returns {boolean}
 */
export function shouldMoveToNextProvider(error, providerAttempts = 0) {
  // 没有错误，不需要切换
  if (!error) return false;
  
  // 特定错误类型应该立即切换 provider
  const immediateSwitchCodes = [
    'resend_daily_limit_reached',
    'smtp_daily_limit_reached',
    'rate_limit_exceeded',
    'invalid_api_key',
    'authentication_failed',
    'sender_rejected',
    'recipient_rejected'
  ];
  
  if (error.code && immediateSwitchCodes.includes(error.code)) {
    return true;
  }
  
  // 4xx 错误（客户端错误）通常应该切换 provider
  if (error.code && error.code.includes('_http_4')) {
    return true;
  }
  
  // 如果错误可重试且未达到重试上限，不切换 provider
  if (error.retryable && providerAttempts < RETRY_CONFIG.maxProviderAttempts) {
    return false;
  }
  
  // 已经达到重试上限或不可重试错误，切换 provider
  return true;
}

/**
 * 判断是否应该发送到死信队列
 * @param {Object} job - 任务对象
 * @returns {boolean}
 */
export function shouldSendToDlq(job) {
  return (job.attempt || 0) >= RETRY_CONFIG.maxTotalAttempts;
}

/**
 * 计算下一次重试的退避时间（带抖动）
 * @param {number} attempt - 尝试次数
 * @returns {number} 退避时间（毫秒）
 */
export function nextBackoffMs(attempt) {
  const baseBackoff = Math.min(
    RETRY_CONFIG.backoffBaseMs * Math.pow(2, attempt),
    RETRY_CONFIG.backoffMaxMs
  );
  
  // 添加抖动（jitter）防止惊群效应
  const jitter = baseBackoff * RETRY_CONFIG.jitterFactor * Math.random();
  
  return Math.floor(baseBackoff + jitter);
}

/**
 * 获取重试配置
 * @returns {Object}
 */
export function getRetryConfig() {
  return { ...RETRY_CONFIG };
}

/**
 * 判断错误是否为永久性错误（不应重试）
 * @param {Error} error - 错误对象
 * @returns {boolean}
 */
export function isPermanentError(error) {
  if (!error) return false;
  
  const permanentCodes = [
    'invalid_to',
    'invalid_subject',
    'invalid_body',
    'invalid_body_html',
    'body_too_large',
    'invalid_json',
    'invalid_body'
  ];
  
  return permanentCodes.includes(error.code);
}

/**
 * 判断错误是否为临时性错误（应该重试）
 * @param {Error} error - 错误对象
 * @returns {boolean}
 */
export function isTemporaryError(error) {
  if (!error) return false;
  
  // 网络超时、服务器错误等
  const temporaryCodes = [
    'timeout',
    'resend_timeout',
    'graph_timeout',
    'smtp_timeout'
  ];
  
  if (temporaryCodes.some(code => error.code?.includes(code))) {
    return true;
  }
  
  // 5xx 错误通常可以重试
  if (error.code && error.code.includes('_http_5')) {
    return true;
  }
  
  // 429 限流错误可以重试（可能会恢复）
  if (error.code && error.code.includes('_http_429')) {
    return true;
  }
  
  return error.retryable === true;
}
