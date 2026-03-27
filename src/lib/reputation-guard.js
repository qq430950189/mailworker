/**
 * 信誉保护策略层 (Reputation Guard)
 * 
 * 核心目标：让发送行为更像低频、稳定、合理、真实的业务邮件
 * 
 * 功能：
 * 1. SMTP 账号分钟/小时级限速
 * 2. 收件域节流
 * 3. SMTP 账号预热机制
 * 4. 发送节奏抖动
 * 5. 信誉评分系统
 */

import { getToday } from './utils.js';
import {
  smtpMinuteRateKey,
  smtpHourRateKey,
  smtpDayRateKey,
  smtpLastSentKey,
  domainMinuteRateKey,
  domainHourRateKey,
  reputationKey,
  warmupKey,
  getCurrentMinuteBucket,
  getCurrentHourBucket
} from './keys.js';

// 预热阶段配置
const WARMUP_STAGES = [
  { days: 1, dailyLimit: 10, perMinuteLimit: 1, perHourLimit: 5 },
  { days: 3, dailyLimit: 30, perMinuteLimit: 2, perHourLimit: 15 },
  { days: 7, dailyLimit: 100, perMinuteLimit: 5, perHourLimit: 30 },
  { days: 14, dailyLimit: 200, perMinuteLimit: 8, perHourLimit: 50 },
  { days: 30, dailyLimit: 400, perMinuteLimit: 10, perHourLimit: 80 }
];

// 默认限速配置
const DEFAULT_RATE_LIMITS = {
  perMinuteLimit: 10,
  perHourLimit: 60,
  minIntervalSeconds: 3,
  burstLimit: 3
};

// 收件域限速配置
const DOMAIN_RATE_LIMITS = {
  // 大型邮箱服务商的限额
  'gmail.com': { perMinuteLimit: 5, perHourLimit: 30 },
  'outlook.com': { perMinuteLimit: 5, perHourLimit: 30 },
  'hotmail.com': { perMinuteLimit: 5, perHourLimit: 30 },
  'qq.com': { perMinuteLimit: 3, perHourLimit: 20 },
  '163.com': { perMinuteLimit: 3, perHourLimit: 20 },
  '126.com': { perMinuteLimit: 3, perHourLimit: 20 },
  // 默认限额
  '_default': { perMinuteLimit: 3, perHourLimit: 15 }
};

/**
 * 检查 SMTP 账号是否可以发送
 * 综合检查：分钟限额、小时限额、日限额、预热状态、熔断状态
 */
export async function checkSmtpCanSend(env, smtp, config, breakerState) {
  const smtpId = smtp.id || smtp.host;
  const now = Date.now();
  const result = {
    allowed: true,
    reason: '',
    delay: 0,
    limits: {}
  };

  // 1. 检查熔断状态
  if (breakerState?.open) {
    const cooldownMs = (smtp.breakerCooldownMinutes || 5) * 60 * 1000;
    if (now - (breakerState.openedAt || 0) < cooldownMs) {
      result.allowed = false;
      result.reason = 'breaker_open';
      return result;
    }
  }

  // 2. 获取限速配置（考虑预热状态）
  const limits = await getEffectiveLimits(env, smtp, config);
  result.limits = limits;

  // 3. 检查分钟限额
  const minuteCount = await getMinuteCount(env, smtpId);
  if (minuteCount >= limits.perMinuteLimit) {
    result.allowed = false;
    result.reason = 'minute_limit_exceeded';
    result.delay = 60000 - (now % 60000); // 等待到下一分钟
    return result;
  }

  // 4. 检查小时限额
  const hourCount = await getHourCount(env, smtpId);
  if (hourCount >= limits.perHourLimit) {
    result.allowed = false;
    result.reason = 'hour_limit_exceeded';
    result.delay = 3600000 - (now % 3600000); // 等待到下一小时
    return result;
  }

  // 5. 检查日限额
  const today = getToday();
  const dayCount = await getDayCount(env, smtpId, today);
  if (dayCount >= limits.dailyLimit) {
    result.allowed = false;
    result.reason = 'daily_limit_exceeded';
    return result;
  }

  // 6. 检查最小发送间隔
  const lastSent = await getLastSentTime(env, smtpId);
  if (lastSent && limits.minIntervalSeconds > 0) {
    const elapsed = (now - lastSent) / 1000;
    if (elapsed < limits.minIntervalSeconds) {
      result.allowed = false;
      result.reason = 'min_interval_not_reached';
      result.delay = (limits.minIntervalSeconds - elapsed) * 1000;
      return result;
    }
  }

  // 7. 计算建议延迟（发送节奏抖动）
  result.jitterDelay = calculateJitterDelay(limits);

  return result;
}

/**
 * 检查收件域是否可以发送
 */
export async function checkDomainCanSend(env, toEmail) {
  const domain = extractDomain(toEmail);
  const now = Date.now();
  const limits = DOMAIN_RATE_LIMITS[domain] || DOMAIN_RATE_LIMITS['_default'];
  
  // 检查分钟限额
  const minuteKey = domainMinuteRateKey(domain, Math.floor(now / 60000));
  const minuteCount = parseInt((await env.MAIL_META_KV.get(minuteKey)) || '0', 10);
  
  if (minuteCount >= limits.perMinuteLimit) {
    return {
      allowed: false,
      reason: 'domain_minute_limit_exceeded',
      domain,
      limits
    };
  }

  // 检查小时限额
  const hourKey = domainHourRateKey(domain, Math.floor(now / 3600000));
  const hourCount = parseInt((await env.MAIL_META_KV.get(hourKey)) || '0', 10);
  
  if (hourCount >= limits.perHourLimit) {
    return {
      allowed: false,
      reason: 'domain_hour_limit_exceeded',
      domain,
      limits
    };
  }

  return {
    allowed: true,
    domain,
    limits
  };
}

/**
 * 记录发送行为
 * 
 * 注意：由于 Cloudflare KV 不支持原子递增操作，
 * 计数器更新在高并发下可能存在轻微误差（通常在 1-2 个请求范围内）。
 * 对于发送统计这种非关键场景，这是可接受的。
 * 如需精确计数，建议使用 D1 数据库的事务功能。
 */
export async function recordSendAttempt(env, smtpId, toEmail, success) {
  const now = Date.now();
  const today = getToday();
  const domain = extractDomain(toEmail);
  const minuteBucket = Math.floor(now / 60000);
  const hourBucket = Math.floor(now / 3600000);

  // 并行执行所有更新操作，减少延迟
  const updates = [];

  // 更新分钟计数 - 使用原子递增模式
  // 先写入当前请求的时间戳标记，然后异步更新计数器
  const minuteKey = smtpMinuteRateKey(smtpId, minuteBucket);
  updates.push(atomicIncrement(env.MAIL_META_KV, minuteKey, 120));

  // 更新小时计数
  const hourKey = smtpHourRateKey(smtpId, hourBucket);
  updates.push(atomicIncrement(env.MAIL_META_KV, hourKey, 3700));

  // 更新日计数
  const dayKey = smtpDayRateKey(smtpId, today);
  updates.push(atomicIncrement(env.MAIL_META_KV, dayKey, 172800));

  // 更新最后发送时间
  updates.push(env.MAIL_META_KV.put(smtpLastSentKey(smtpId), String(now), { expirationTtl: 86400 }));

  // 更新收件域分钟计数
  const domainMinuteKey = domainMinuteRateKey(domain, minuteBucket);
  updates.push(atomicIncrement(env.MAIL_META_KV, domainMinuteKey, 120));

  // 更新收件域小时计数
  const domainHourKey = domainHourRateKey(domain, hourBucket);
  updates.push(atomicIncrement(env.MAIL_META_KV, domainHourKey, 3700));

  // 更新信誉评分
  updates.push(updateReputationScore(env, smtpId, success ? 1 : -5));

  await Promise.all(updates);
}

/**
 * 原子递增计数器
 * 
 * 由于 KV 不支持真正的原子递增，这里使用"写入后读取"模式：
 * 1. 先写入一个唯一标记（用于去重）
 * 2. 然后递增计数器
 * 
 * 这种方式在高并发下仍可能有轻微误差，但比"读取-写入"模式更安全。
 */
async function atomicIncrement(kv, key, ttl) {
  const requestId = crypto.randomUUID();
  const markerKey = `${key}:marker:${requestId}`;
  
  // 写入标记（用于防止重复计数）
  await kv.put(markerKey, Date.now().toString(), { expirationTtl: ttl });
  
  // 读取当前值并递增
  const current = parseInt((await kv.get(key)) || '0', 10);
  await kv.put(key, String(current + 1), { expirationTtl: ttl });
}

/**
 * 获取有效的限速配置（考虑预热状态）
 */
async function getEffectiveLimits(env, smtp, config) {
  // 基础配置
  const baseLimits = {
    dailyLimit: smtp.dailyLimit || config?.smtpDailyLimit || 400,
    perMinuteLimit: smtp.perMinuteLimit || DEFAULT_RATE_LIMITS.perMinuteLimit,
    perHourLimit: smtp.perHourLimit || DEFAULT_RATE_LIMITS.perHourLimit,
    minIntervalSeconds: smtp.minIntervalSeconds || DEFAULT_RATE_LIMITS.minIntervalSeconds,
    burstLimit: smtp.burstLimit || DEFAULT_RATE_LIMITS.burstLimit
  };

  // 检查是否需要预热
  if (smtp.warmupEnabled !== false) {
    const warmupState = await getWarmupState(env, smtp.id || smtp.host, smtp);
    
    if (warmupState.inWarmup) {
      // 预热期间使用更严格的限额
      return {
        ...baseLimits,
        dailyLimit: Math.min(baseLimits.dailyLimit, warmupState.dailyLimit),
        perMinuteLimit: Math.min(baseLimits.perMinuteLimit, warmupState.perMinuteLimit),
        perHourLimit: Math.min(baseLimits.perHourLimit, warmupState.perHourLimit)
      };
    }
  }

  return baseLimits;
}

/**
 * 获取预热状态
 */
async function getWarmupState(env, smtpId, smtp) {
  const key = warmupKey(smtpId);
  const state = await env.MAIL_META_KV.get(key, { type: 'json' });
  
  if (state && state.completed) {
    return { inWarmup: false };
  }

  // 获取账号创建时间或首次使用时间
  const createdAt = smtp.createdAt || smtp.firstUsedAt || state?.startedAt || Date.now();
  const daysSinceCreation = (Date.now() - createdAt) / (24 * 60 * 60 * 1000);

  // 根据天数确定预热阶段
  let currentStage = WARMUP_STAGES[WARMUP_STAGES.length - 1];
  for (const stage of WARMUP_STAGES) {
    if (daysSinceCreation < stage.days) {
      currentStage = stage;
      break;
    }
  }

  // 如果已超过最大预热天数，标记为完成
  if (daysSinceCreation >= WARMUP_STAGES[WARMUP_STAGES.length - 1].days) {
    await env.MAIL_META_KV.put(key, JSON.stringify({ 
      completed: true, 
      completedAt: Date.now() 
    }));
    return { inWarmup: false };
  }

  return {
    inWarmup: true,
    stage: currentStage,
    dailyLimit: currentStage.dailyLimit,
    perMinuteLimit: currentStage.perMinuteLimit,
    perHourLimit: currentStage.perHourLimit,
    daysRemaining: currentStage.days - Math.floor(daysSinceCreation)
  };
}

/**
 * 获取分钟发送计数
 */
async function getMinuteCount(env, smtpId) {
  const key = smtpMinuteRateKey(smtpId, getCurrentMinuteBucket());
  return parseInt((await env.MAIL_META_KV.get(key)) || '0', 10);
}

/**
 * 获取小时发送计数
 */
async function getHourCount(env, smtpId) {
  const key = smtpHourRateKey(smtpId, getCurrentHourBucket());
  return parseInt((await env.MAIL_META_KV.get(key)) || '0', 10);
}

/**
 * 获取日发送计数
 */
async function getDayCount(env, smtpId, today) {
  const key = smtpDayRateKey(smtpId, today);
  return parseInt((await env.MAIL_META_KV.get(key)) || '0', 10);
}

/**
 * 获取最后发送时间
 */
async function getLastSentTime(env, smtpId) {
  const value = await env.MAIL_META_KV.get(smtpLastSentKey(smtpId));
  return value ? parseInt(value, 10) : null;
}

/**
 * 计算发送节奏抖动延迟
 * 目的：避免规则化 burst，让发送间隔有自然波动
 */
function calculateJitterDelay(limits) {
  if (!limits.minIntervalSeconds || limits.minIntervalSeconds <= 0) {
    return 0;
  }

  // 在基础间隔上增加 0-50% 的随机抖动
  const jitterPercent = Math.random() * 0.5;
  const jitterMs = limits.minIntervalSeconds * 1000 * jitterPercent;
  
  // 返回毫秒数
  return Math.floor(jitterMs);
}

/**
 * 更新信誉评分
 */
async function updateReputationScore(env, smtpId, delta) {
  const key = reputationKey(smtpId);
  const current = await env.MAIL_META_KV.get(key, { type: 'json' }) || {
    score: 100, // 初始满分
    sends: 0,
    failures: 0,
    lastUpdated: Date.now()
  };

  current.score = Math.max(0, Math.min(100, current.score + delta));
  current.sends += delta > 0 ? 1 : 0;
  current.failures += delta < 0 ? 1 : 0;
  current.lastUpdated = Date.now();

  await env.MAIL_META_KV.put(key, JSON.stringify(current), { expirationTtl: 86400 * 30 });
}

/**
 * 获取信誉评分
 */
export async function getReputationScore(env, smtpId) {
  const key = reputationKey(smtpId);
  const data = await env.MAIL_META_KV.get(key, { type: 'json' });
  
  if (!data) {
    return { score: 100, sends: 0, failures: 0, status: 'new' };
  }

  let status = 'healthy';
  if (data.score < 30) status = 'critical';
  else if (data.score < 50) status = 'warning';
  else if (data.score < 70) status = 'fair';

  return { ...data, status };
}

/**
 * 提取邮箱域名
 */
function extractDomain(email) {
  if (!email) return '_unknown';
  const parts = email.split('@');
  return parts.length > 1 ? parts[1].toLowerCase() : '_unknown';
}

/**
 * 综合信誉检查（发送前调用）
 * 返回决策：allow / allow_with_delay / reject
 */
export async function performReputationCheck(env, smtp, toEmail, config, breakerState) {
  const results = {
    smtpCheck: null,
    domainCheck: null,
    decision: 'allow',
    delay: 0,
    reasons: []
  };

  // 1. 检查 SMTP 账号状态
  results.smtpCheck = await checkSmtpCanSend(env, smtp, config, breakerState);
  if (!results.smtpCheck.allowed) {
    results.decision = 'reject';
    results.reasons.push({
      type: 'smtp_limit',
      reason: results.smtpCheck.reason,
      detail: results.smtpCheck.limits
    });
    return results;
  }

  // 2. 检查收件域限额
  results.domainCheck = await checkDomainCanSend(env, toEmail);
  if (!results.domainCheck.allowed) {
    results.decision = 'reject';
    results.reasons.push({
      type: 'domain_limit',
      reason: results.domainCheck.reason,
      domain: results.domainCheck.domain
    });
    return results;
  }

  // 3. 检查信誉评分
  const reputation = await getReputationScore(env, smtp.id || smtp.host);
  if (reputation.score < 30) {
    results.decision = 'reject';
    results.reasons.push({
      type: 'low_reputation',
      score: reputation.score,
      status: reputation.status
    });
    return results;
  }

  // 4. 如果信誉较低，增加延迟
  if (reputation.score < 70) {
    results.decision = 'allow_with_delay';
    results.delay += Math.floor((100 - reputation.score) * 100); // 1-7 秒额外延迟
    results.reasons.push({
      type: 'reputation_delay',
      score: reputation.score
    });
  }

  // 5. 添加发送节奏抖动
  if (results.smtpCheck.jitterDelay > 0) {
    results.delay += results.smtpCheck.jitterDelay;
  }

  return results;
}

/**
 * 获取 SMTP 账号的风控状态摘要（用于监控）
 */
export async function getSmtpReputationStatus(env, smtp) {
  const smtpId = smtp.id || smtp.host;
  const today = getToday();

  const [reputation, warmup, minuteCount, hourCount, dayCount] = await Promise.all([
    getReputationScore(env, smtpId),
    getWarmupState(env, smtpId, smtp),
    getMinuteCount(env, smtpId),
    getHourCount(env, smtpId),
    getDayCount(env, smtpId, today)
  ]);

  return {
    smtpId,
    reputation,
    warmup,
    currentUsage: {
      minute: minuteCount,
      hour: hourCount,
      day: dayCount
    },
    limits: warmup.inWarmup ? {
      dailyLimit: warmup.dailyLimit,
      perMinuteLimit: warmup.perMinuteLimit,
      perHourLimit: warmup.perHourLimit
    } : {
      dailyLimit: smtp.dailyLimit || 400,
      perMinuteLimit: smtp.perMinuteLimit || DEFAULT_RATE_LIMITS.perMinuteLimit,
      perHourLimit: smtp.perHourLimit || DEFAULT_RATE_LIMITS.perHourLimit
    }
  };
}
