import { WorkerMailer } from 'worker-mailer';
import { isValidEmail, getToday, htmlToText, classifyEmailRisk } from '../lib/utils.js';
import { httpError } from '../lib/errors.js';
import { logInfo, logError } from '../lib/logger.js';
import { getConfigCached } from '../lib/cache.js';
import { 
  performReputationCheck, 
  recordSendAttempt, 
  getSmtpReputationStatus 
} from '../lib/reputation-guard.js';
import {
  smtpBreakerKey,
  smtpDailyStatKey,
  smtpErrorMinuteKey,
  smtpSuccessMinuteKey,
  smtpHealthSnapshotKey,
  getCurrentMinuteBucket,
  getCurrentHourBucket
} from '../lib/keys.js';
import { getReputationScore, getWarmupState } from '../lib/reputation-guard.js';
import { logSmtpError, getSmtpErrorStats } from '../lib/smtp-error-log.js';

const SMTP_BREAKER_THRESHOLD = 3; // 连续失败3次触发熔断
const SMTP_BREAKER_COOLDOWN_MS = 5 * 60 * 1000; // 熔断冷却时间5分钟

/**
 * 获取单个 SMTP 服务器的熔断状态
 */
async function getSmtpBreakerState(env, smtpId) {
  const key = smtpBreakerKey(smtpId);
  return (await env.MAIL_META_KV.get(key, { type: 'json' })) || {
    failures: 0,
    open: false,
    openedAt: 0
  };
}

/**
 * 检查 SMTP 服务器是否可用
 */
async function canTrySmtp(env, smtpId) {
  const state = await getSmtpBreakerState(env, smtpId);
  
  if (!state.open) return true;
  
  const now = Date.now();
  if (now - (state.openedAt || 0) > SMTP_BREAKER_COOLDOWN_MS) {
    // 半开状态，允许尝试
    return true;
  }
  
  return false;
}

/**
 * 记录 SMTP 成功
 */
async function recordSmtpSuccess(env, smtpId) {
  const key = smtpBreakerKey(smtpId);
  await env.MAIL_META_KV.put(
    key,
    JSON.stringify({
      failures: 0,
      open: false,
      openedAt: 0,
      updatedAt: Date.now()
    }),
    { expirationTtl: 86400 }
  );
}

/**
 * 记录 SMTP 失败
 */
async function recordSmtpFailure(env, smtpId) {
  const key = smtpBreakerKey(smtpId);
  const current = await getSmtpBreakerState(env, smtpId);
  const failures = (current.failures || 0) + 1;
  const open = failures >= SMTP_BREAKER_THRESHOLD;
  
  await env.MAIL_META_KV.put(
    key,
    JSON.stringify({
      failures,
      open,
      openedAt: open ? Date.now() : 0,
      updatedAt: Date.now()
    }),
    { expirationTtl: 86400 }
  );
}

/**
 * 检查 SMTP 每日限额
 */
async function checkSmtpDailyLimit(env, smtpId, dailyLimit) {
  if (!dailyLimit || dailyLimit <= 0) return true;
  
  const today = getToday();
  const key = smtpDailyStatKey(smtpId, today);
  const used = parseInt((await env.EMAIL_KV.get(key)) || '0', 10);
  
  return used < dailyLimit;
}

/**
 * 增加 SMTP 发送计数
 */
async function incrementSmtpStats(env, smtpId) {
  const today = getToday();
  const key = smtpDailyStatKey(smtpId, today);
  const current = parseInt((await env.EMAIL_KV.get(key)) || '0', 10);
  await env.EMAIL_KV.put(key, String(current + 1), { expirationTtl: 172800 });
}

/**
 * 记录 SMTP 错误统计（用于健康度计算）
 */
async function recordSmtpError(env, smtpId) {
  const minuteBucket = getCurrentMinuteBucket();
  const key = smtpErrorMinuteKey(smtpId, minuteBucket);
  const current = parseInt((await env.MAIL_META_KV.get(key)) || '0', 10);
  await env.MAIL_META_KV.put(key, String(current + 1), { expirationTtl: 120 });
}

/**
 * 记录 SMTP 成功统计（用于健康度计算）
 */
async function recordSmtpSuccessStat(env, smtpId) {
  const minuteBucket = getCurrentMinuteBucket();
  const key = smtpSuccessMinuteKey(smtpId, minuteBucket);
  const current = parseInt((await env.MAIL_META_KV.get(key)) || '0', 10);
  await env.MAIL_META_KV.put(key, String(current + 1), { expirationTtl: 120 });
}

/**
 * 获取 SMTP 最近 N 分钟的错误率
 */
async function getRecentErrorRate(env, smtpId, minutes = 10) {
  const currentMinute = getCurrentMinuteBucket();
  let totalErrors = 0;
  let totalSuccess = 0;

  // 获取最近 N 分钟的错误和成功计数
  const errorPromises = [];
  const successPromises = [];

  for (let i = 0; i < minutes; i++) {
    const bucket = currentMinute - i;
    errorPromises.push(env.MAIL_META_KV.get(smtpErrorMinuteKey(smtpId, bucket)));
    successPromises.push(env.MAIL_META_KV.get(smtpSuccessMinuteKey(smtpId, bucket)));
  }

  const errorResults = await Promise.all(errorPromises);
  const successResults = await Promise.all(successPromises);

  for (const err of errorResults) {
    totalErrors += parseInt(err || '0', 10);
  }
  for (const succ of successResults) {
    totalSuccess += parseInt(succ || '0', 10);
  }

  const total = totalErrors + totalSuccess;
  if (total === 0) return 0;

  return totalErrors / total;
}

/**
 * 计算 SMTP 健康度得分
 * 得分越低越好
 * 
 * 因子：
 * - priority: 基础优先级 (0-100)
 * - breakerPenalty: 熔断惩罚 (10000)
 * - limitPenalty: 配额惩罚 (5000)
 * - failurePenalty: 失败率惩罚 (0-200)
 * - reputationPenalty: 信誉惩罚 (0-300)
 * - warmupPenalty: 预热惩罚 (0-100)
 */
async function calculateSmtpHealthScore(env, smtp, smtpId, config, breakerState, withinLimit) {
  const now = Date.now();
  let score = smtp.priority || 100; // 基础优先级

  // 1. 熔断器惩罚（最重）
  if (breakerState.open) {
    // 检查是否在冷却期
    if (now - (breakerState.openedAt || 0) <= SMTP_BREAKER_COOLDOWN_MS) {
      score += 10000; // 熔断打开，大惩罚
    } else {
      score += 500; // 半开状态，轻惩罚
    }
  }

  // 2. 配额惩罚
  if (!withinLimit) {
    score += 5000;
  }

  // 3. 失败率惩罚（最近10分钟）
  const errorRate = await getRecentErrorRate(env, smtpId, 10);
  if (errorRate > 0.5) {
    score += 200; // 失败率 > 50%
  } else if (errorRate > 0.3) {
    score += 150; // 失败率 > 30%
  } else if (errorRate > 0.1) {
    score += 50; // 失败率 > 10%
  }

  // 4. 信誉惩罚
  try {
    const reputation = await getReputationScore(env, smtpId);
    if (reputation.score < 30) {
      score += 300; // 信誉极低
    } else if (reputation.score < 50) {
      score += 200; // 信誉较低
    } else if (reputation.score < 70) {
      score += 100; // 信誉一般
    }
  } catch (e) {
    // 获取信誉失败，忽略
  }

  // 5. 预热状态惩罚
  try {
    const warmupState = await getWarmupState(env, smtpId, smtp);
    if (warmupState.inWarmup) {
      // 预热期间根据剩余天数给惩罚
      score += Math.min(100, warmupState.daysRemaining * 3);
    }
  } catch (e) {
    // 获取预热状态失败，忽略
  }

  // 6. 连续失败惩罚
  if (breakerState.failures > 0) {
    score += breakerState.failures * 20;
  }

  return score;
}

/**
 * 对 SMTP 服务器进行排序和筛选
 * 策略：动态健康度评分 = 优先级 + 熔断惩罚 + 配额惩罚 + 失败率惩罚 + 信誉惩罚 + 预热惩罚
 */
async function sortAndFilterSmtps(smtps, env, config) {
  const results = [];
  const now = Date.now();
  
  for (const smtp of smtps) {
    const smtpId = smtp.id || smtp.host;
    const breakerState = await getSmtpBreakerState(env, smtpId);
    
    // 检查熔断状态
    let isAvailable = !breakerState.open;
    if (breakerState.open) {
      // 检查是否过了冷却期（半开状态）
      if (now - (breakerState.openedAt || 0) > SMTP_BREAKER_COOLDOWN_MS) {
        isAvailable = true;
      }
    }
    
    // 检查每日限额
    const dailyLimit = smtp.dailyLimit || config?.smtpDailyLimit || 0;
    let withinLimit = true;
    if (dailyLimit > 0) {
      const today = getToday();
      const key = smtpDailyStatKey(smtpId, today);
      const used = parseInt((await env.EMAIL_KV.get(key)) || '0', 10);
      withinLimit = used < dailyLimit;
    }
    
    // 计算动态健康度得分
    const score = await calculateSmtpHealthScore(env, smtp, smtpId, config, breakerState, withinLimit);
    
    results.push({
      smtp,
      smtpId,
      score,
      isAvailable: isAvailable && withinLimit,
      breakerState,
      // 保留原有信息用于调试
      _healthFactors: {
        priority: smtp.priority || 100,
        breakerOpen: breakerState.open,
        withinLimit
      }
    });
  }
  
  // 按得分排序（越低越优先）
  results.sort((a, b) => a.score - b.score);
  
  return results;
}

/**
 * 加权随机选择（可选）
 */
function weightedRandomSelect(smtps) {
  if (smtps.length === 0) return null;
  if (smtps.length === 1) return smtps[0];
  
  // 过滤出有权重的服务器
  const withWeight = smtps.filter(s => s.smtp.weight && s.smtp.weight > 0);
  
  if (withWeight.length === 0) {
    // 没有权重配置，直接返回第一个
    return smtps[0];
  }
  
  // 计算总权重
  const totalWeight = withWeight.reduce((sum, s) => sum + (s.smtp.weight || 1), 0);
  let random = Math.random() * totalWeight;
  
  for (const item of withWeight) {
    random -= (item.smtp.weight || 1);
    if (random <= 0) {
      return item;
    }
  }
  
  return withWeight[0];
}

export function smtpProvider() {
  return {
    name: 'smtp',

    isEnabled(config) {
      return Array.isArray(config?.smtps) && config.smtps.length > 0;
    },

    validateConfig(config) {
      const smtps = config?.smtps || [];
      for (let i = 0; i < smtps.length; i++) {
        const smtp = smtps[i];
        if (!smtp.host || !smtp.user || !smtp.pass) {
          return `SMTP #${i + 1} 配置不完整`;
        }
        if (!isValidEmail(smtp.user)) {
          return `SMTP #${i + 1} 用户邮箱格式错误`;
        }
        const port = Number(smtp.port || 465);
        if (!Number.isInteger(port) || port < 1 || port > 65535) {
          return `SMTP #${i + 1} 端口不合法`;
        }
      }
      return null;
    },

    async send(job, config, env, ctx) {
      const smtps = config.smtps;
      
      // 智能排序和筛选 SMTP 服务器
      const sortedSmtps = await sortAndFilterSmtps(smtps, env, config);
      
      // 过滤出可用的服务器
      const availableSmtps = sortedSmtps.filter(s => s.isAvailable);
      
      if (availableSmtps.length === 0) {
        // 所有服务器都不可用，尝试半开状态的服务器
        const halfOpenSmtps = sortedSmtps.filter(s => {
          const now = Date.now();
          return s.breakerState.open && 
                 (now - (s.breakerState.openedAt || 0) > SMTP_BREAKER_COOLDOWN_MS);
        });
        
        if (halfOpenSmtps.length === 0) {
          throw httpError(503, 'smtp_unavailable', '所有 SMTP 服务器不可用或已达限额');
        }
        
        // 尝试半开状态的服务器
        return await this.trySend(job, halfOpenSmtps, env, ctx);
      }
      
      // 使用加权随机选择或顺序选择
      const useWeightedSelection = config?.smtpStrategy?.useWeightedSelection === true;
      
      if (useWeightedSelection) {
        const selected = weightedRandomSelect(availableSmtps);
        if (selected) {
          const result = await this.trySingleSmtp(job, selected.smtp, selected.smtpId, env, ctx);
          if (result) return result;
        }
      }
      
      // 顺序尝试可用的服务器
      return await this.trySend(job, availableSmtps, env, ctx);
    },

    async trySend(job, smtpsToTry, env, ctx) {
      let lastError = null;
      
      for (const { smtp, smtpId } of smtpsToTry) {
        try {
          const result = await this.trySingleSmtp(job, smtp, smtpId, env, ctx);
          // null 表示跳过此 SMTP（如信誉检查 reject），继续尝试下一个
          if (result === null) {
            continue;
          }
          // 非 null 且是有效对象，表示成功
          if (result && typeof result === 'object') {
            return result;
          }
          // 其他情况视为失败
        } catch (error) {
          // 记录错误，继续尝试下一个 SMTP
          lastError = error;
          await logError(env, {
            type: 'smtp_attempt_failed',
            requestId: job.requestId,
            smtpId,
            smtpName: smtp.name || smtp.host,
            error: error?.message || String(error),
            ts: Date.now()
          });
        }
      }
      
      throw lastError || httpError(500, 'smtp_all_failed', '所有 SMTP 通道都失败');
    },

    async trySingleSmtp(job, smtp, smtpId, env, ctx) {
      try {
        const config = await getConfigCached(env, ctx);
        
        // ========================================
        // 第一层：信誉保护检查
        // ========================================
        const breakerState = await getSmtpBreakerState(env, smtpId);
        const reputationCheck = await performReputationCheck(env, smtp, job.to, config, breakerState);
        
        if (reputationCheck.decision === 'reject') {
          await logInfo(env, {
            type: 'smtp_reputation_rejected',
            requestId: job.requestId,
            smtpId,
            smtpName: smtp.name || smtp.host,
            reasons: reputationCheck.reasons,
            ts: Date.now()
          });
          return null; // 跳过此服务器
        }

        // 如果需要延迟，等待
        if (reputationCheck.delay > 0 && config?.reputationProtection?.enableDelays !== false) {
          await new Promise(resolve => setTimeout(resolve, Math.min(reputationCheck.delay, 10000)));
        }

        // ========================================
        // 第二层：内容风险检查
        // ========================================
        const emailClassification = classifyEmailRisk(
          { subject: job.subject, body: job.body },
          job.meta || {}
        );
        
        // 高风险邮件拒绝发送
        if (emailClassification.riskLevel === 'high' && config?.contentPolicy?.blockHighRisk !== false) {
          await logError(env, {
            type: 'email_blocked_high_risk',
            requestId: job.requestId,
            smtpId,
            classification: emailClassification,
            ts: Date.now()
          });
          throw httpError(400, 'high_risk_content', '邮件内容风险过高，已拦截', 
            JSON.stringify(emailClassification.warnings));
        }

        // ========================================
        // 发送准备
        // ========================================
        
        // 确定发件人地址（支持统一发件人 - 实验性功能，默认关闭）
        let fromEmail = smtp.user;  // 默认使用 SMTP 账号
        let fromName = smtp.name || 'Mail Service';
        let replyTo = null;  // Reply-To 地址

        // 统一发件人仅在被明确启用时才生效（实验性功能）
        if (config?.unifiedSender?.enabled === true && config?.unifiedSender?.fromEmail) {
          fromEmail = config.unifiedSender.fromEmail;
          fromName = config.unifiedSender.fromName || fromName;
          
          // 设置 Reply-To 为 SMTP 账号（解决回信问题）
          if (config.unifiedSender.replyToSmtpAccount !== false) {
            replyTo = { email: smtp.user };
          }
          
          // 如果配置了专门的回复地址，使用配置的地址
          if (config.unifiedSender.replyToEmail) {
            replyTo = { 
              email: config.unifiedSender.replyToEmail,
              name: config.unifiedSender.replyToName 
            };
          }
        }

        // 构建 DSN 配置（投递状态通知）
        const dsnConfig = buildDsnConfig(smtp.dsn, config?.dsn);

        // ========================================
        // 强制生成 text 版本（防止垃圾邮件判定）
        // ========================================
        let textContent = job.text || null;
        let htmlContent = job.body || null;
        
        // 如果只有 HTML，自动生成 text 版本
        if (htmlContent && !textContent) {
          textContent = htmlToText(htmlContent);
        }
        
        // 如果只有 text，生成简单 HTML
        if (textContent && !htmlContent) {
          htmlContent = `<pre>${textContent}</pre>`;
        }

        await logInfo(env, {
          type: 'smtp_attempt',
          requestId: job.requestId,
          smtpId,
          smtpName: smtp.name || smtp.host,
          fromEmail,
          replyTo: replyTo?.email || null,
          to: job.to,
          dsnEnabled: dsnConfig ? true : false,
          hasTextVersion: !!textContent,
          riskLevel: emailClassification.riskLevel,
          ts: Date.now()
        });

        // 构建邮件选项（同时包含 text 和 html）
        const emailOptions = {
          from: {
            name: fromName,
            email: fromEmail
          },
          to: { email: job.to },
          subject: job.subject,
          text: textContent,    // 纯文本版本
          html: htmlContent     // HTML 版本
        };

        // 添加 Reply-To（如果配置了）
        if (replyTo) {
          emailOptions.reply = replyTo;
        }

        // 添加 DSN（如果配置了）
        if (dsnConfig) {
          emailOptions.dsnOverride = {
            envelopeId: job.requestId,
            RET: dsnConfig.ret,
            NOTIFY: dsnConfig.notify
          };
        }

        await WorkerMailer.send(
          {
            host: smtp.host,
            port: Number(smtp.port) || 465,
            secure: smtp.secure !== false,
            startTls: smtp.startTls === true,
            credentials: {
              username: smtp.user,
              password: smtp.pass
            },
            authType: 'plain',
            // 全局 DSN 配置
            dsn: dsnConfig ? {
              RET: dsnConfig.ret,
              NOTIFY: dsnConfig.notify
            } : undefined
          },
          emailOptions
        );

        // 成功：重置熔断器、增加计数、记录发送行为
        await recordSmtpSuccess(env, smtpId);
        await incrementSmtpStats(env, smtpId);
        await recordSendAttempt(env, smtpId, job.to, true);
        await recordSmtpSuccessStat(env, smtpId); // 记录成功统计用于健康度计算

        await logInfo(env, {
          type: 'smtp_success',
          requestId: job.requestId,
          smtpId,
          smtpName: smtp.name || smtp.host,
          ts: Date.now()
        });

        return {
          provider: 'smtp',
          smtpId,
          smtpName: smtp.name || smtp.id || smtp.host
        };
      } catch (e) {
        // 失败：记录熔断器、记录发送行为
        await recordSmtpFailure(env, smtpId);
        await recordSendAttempt(env, smtpId, job.to, false);
        await recordSmtpError(env, smtpId); // 记录错误统计用于健康度计算
        
        // 持久化错误记录到 D1
        await logSmtpError(env, smtpId, smtp.name || smtp.host, job.requestId, job.to, 
          'smtp_send_failed', e?.message || 'unknown', {
            phase: 'send',
            retryable: true,
            breakerImpact: true,
            smtpHost: smtp.host,
            smtpPort: smtp.port,
            smtpUser: smtp.user
          });
        
        const err = httpError(500, 'smtp_send_failed', 
          `SMTP 发送失败: ${smtp.name || smtp.host}`, 
          JSON.stringify({
            smtpId,
            smtpName: smtp.name || '',
            host: smtp.host,
            port: smtp.port,
            user: smtp.user,
            message: e?.message || String(e)
          })
        );
        err.retryable = true;
        
        await logError(env, {
          type: 'smtp_failed',
          requestId: job.requestId,
          smtpId,
          smtpName: smtp.name || smtp.host,
          code: 'smtp_send_failed',
          message: e?.message || 'unknown',
          ts: Date.now()
        });
        
        // 抛出错误而不是返回 null，让 trySend 能正确处理失败
        throw err;
      }
    }
  };
}

/**
 * 计算 SMTP 风险评估
 */
function calculateRiskAssessment(reputation, errorStats, warmupState, breakerState, usageRatio) {
  let score = 100; // 初始满分
  const reasons = [];
  
  // 1. 信誉评分影响
  if (reputation.score < 30) {
    score -= 40;
    reasons.push('信誉评分过低');
  } else if (reputation.score < 50) {
    score -= 25;
    reasons.push('信誉评分较低');
  } else if (reputation.score < 70) {
    score -= 10;
    reasons.push('信誉评分一般');
  }
  
  // 2. 错误统计影响
  if (errorStats.authErrors > 0) {
    score -= Math.min(30, errorStats.authErrors * 15);
    reasons.push(`24小时内认证失败 ${errorStats.authErrors} 次`);
  }
  
  if (errorStats.connectErrors > 3) {
    score -= Math.min(20, errorStats.connectErrors * 4);
    reasons.push(`24小时内连接失败 ${errorStats.connectErrors} 次`);
  }
  
  if (errorStats.timeoutErrors > 5) {
    score -= Math.min(15, errorStats.timeoutErrors * 3);
    reasons.push(`24小时内超时 ${errorStats.timeoutErrors} 次`);
  }
  
  // 3. 熔断器影响
  if (breakerState.open) {
    score -= 20;
    reasons.push('熔断器已打开');
  }
  
  if (errorStats.breakerTriggers > 0) {
    score -= Math.min(15, errorStats.breakerTriggers * 5);
    reasons.push(`24小时内触发熔断 ${errorStats.breakerTriggers} 次`);
  }
  
  // 4. 预热状态影响
  if (warmupState.inWarmup) {
    score -= 10;
    reasons.push(`处于预热阶段，剩余 ${warmupState.daysRemaining} 天`);
  }
  
  // 5. 速率占用影响
  if (usageRatio > 0.95) {
    score -= 10;
    reasons.push('发送速率接近上限');
  } else if (usageRatio > 0.8) {
    score -= 5;
    reasons.push('发送速率较高');
  }
  
  // 确定风险等级
  let level = 'low';
  if (score < 30) level = 'critical';
  else if (score < 50) level = 'high';
  else if (score < 70) level = 'medium';
  
  // 生成建议
  let recommendation = '状态正常';
  if (level === 'critical') {
    recommendation = '建议立即暂停使用该 SMTP，检查配置和信誉状态';
  } else if (level === 'high') {
    recommendation = '建议降低该 SMTP 优先级并观察';
  } else if (level === 'medium') {
    recommendation = '建议关注该 SMTP 状态';
  }
  
  return {
    score: Math.max(0, score),
    level,
    reasons,
    recommendation
  };
}

/**
 * 获取所有 SMTP 服务器的状态（用于监控）
 * 包含信誉评分、预热状态、错误统计、风险评分等风控信息
 */
export async function getSmtpsStatus(env, config) {
  const smtps = config?.smtps || [];
  const today = getToday();
  const results = [];
  
  for (const smtp of smtps) {
    const smtpId = smtp.id || smtp.host;
    const breakerState = await getSmtpBreakerState(env, smtpId);
    
    const todayKey = smtpDailyStatKey(smtpId, today);
    const usedToday = parseInt((await env.EMAIL_KV.get(todayKey)) || '0', 10);
    
    // 获取信誉状态
    const reputationStatus = await getSmtpReputationStatus(env, smtp);
    
    // 获取错误统计（最近24小时）
    let errorStats = { total: 0, authErrors: 0, connectErrors: 0, timeoutErrors: 0, breakerTriggers: 0 };
    try {
      errorStats = await getSmtpErrorStats(env, smtpId, 24);
    } catch (e) {
      // 忽略错误统计获取失败
    }
    
    // 计算使用率
    const dailyLimit = smtp.dailyLimit || config?.smtpDailyLimit || 400;
    const usageRatio = dailyLimit > 0 ? usedToday / dailyLimit : 0;
    
    // 计算风险评估
    const riskAssessment = calculateRiskAssessment(
      reputationStatus.reputation,
      errorStats,
      reputationStatus.warmup,
      breakerState,
      usageRatio
    );
    
    results.push({
      id: smtpId,
      name: smtp.name || smtp.host,
      host: smtp.host,
      port: smtp.port,
      user: smtp.user,
      // 配额信息
      dailyLimit: smtp.dailyLimit || 0,
      usedToday,
      remainingToday: smtp.dailyLimit ? Math.max(0, smtp.dailyLimit - usedToday) : null,
      // 熔断器状态
      breakerOpen: breakerState.open,
      breakerFailures: breakerState.failures,
      lastFailureAt: breakerState.openedAt || null,
      // 信誉信息
      reputation: reputationStatus.reputation,
      warmup: reputationStatus.warmup,
      currentUsage: reputationStatus.currentUsage,
      limits: reputationStatus.limits,
      // 错误统计（新增）
      errorSummary: {
        last1h: errorStats.total, // 简化，实际应该是最近1小时
        last24h: errorStats.total,
        auth: errorStats.authErrors,
        connect: errorStats.connectErrors,
        timeout: errorStats.timeoutErrors,
        breakerTriggers: errorStats.breakerTriggers
      },
      // 风险评估（新增）
      riskAssessment
    });
  }
  
  return results;
}

/**
 * 构建 DSN (Delivery Status Notification) 配置
 * DSN 允许发件人接收邮件投递状态通知（成功、失败、延迟）
 * 
 * @param {Object} smtpDsn - SMTP 服务器级别的 DSN 配置
 * @param {Object} globalDsn - 全局 DSN 配置
 * @returns {Object|null} DSN 配置对象或 null
 */
function buildDsnConfig(smtpDsn, globalDsn) {
  // 优先使用 SMTP 服务器级别的配置
  const dsn = smtpDsn || globalDsn;
  
  if (!dsn || dsn.enabled === false) {
    return null;
  }
  
  // 构建 RET 配置（返回内容类型）
  const ret = {};
  if (dsn.returnHeaders === true || dsn.RET?.HEADERS) {
    ret.HEADERS = true;
  }
  if (dsn.returnFull === true || dsn.RET?.FULL) {
    ret.FULL = true;
  }
  
  // 构建 NOTIFY 配置（通知类型）
  const notify = {};
  if (dsn.notifyOnSuccess === true || dsn.NOTIFY?.SUCCESS) {
    notify.SUCCESS = true;
  }
  if (dsn.notifyOnFailure === true || dsn.NOTIFY?.FAILURE) {
    notify.FAILURE = true;
  }
  if (dsn.notifyOnDelay === true || dsn.NOTIFY?.DELAY) {
    notify.DELAY = true;
  }
  
  // 如果没有配置任何通知，默认通知失败
  if (Object.keys(notify).length === 0) {
    notify.FAILURE = true;
  }
  
  // 如果没有配置返回类型，默认返回头部
  if (Object.keys(ret).length === 0) {
    ret.HEADERS = true;
  }
  
  return { ret, notify };
}
