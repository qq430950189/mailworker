import { isValidEmail } from './utils.js';
import { httpError } from './errors.js';

export function validateMessagePayload(body) {
  if (!body || typeof body !== 'object') {
    throw httpError(400, 'invalid_body', '请求体必须是 JSON 对象');
  }

  if (!body.to || !isValidEmail(body.to)) {
    throw httpError(400, 'invalid_to', '收件人邮箱格式不正确');
  }

  if (!body.subject || typeof body.subject !== 'string') {
    throw httpError(400, 'invalid_subject', '邮件主题不能为空');
  }

  if (body.subject.trim().length === 0 || body.subject.length > 200) {
    throw httpError(400, 'invalid_subject', '邮件主题长度不合法');
  }

  if (!body.body || typeof body.body !== 'string') {
    throw httpError(400, 'invalid_body_html', '邮件正文不能为空');
  }

  if (body.body.length > 200000) {
    throw httpError(400, 'body_too_large', '邮件正文过大');
  }
}

export function validateConfigPayload(config) {
  const errors = [];

  if (!config || typeof config !== 'object') {
    return ['配置必须是对象'];
  }

  // 验证统一发件人配置（实验性功能）
  if (config.unifiedSender?.enabled === true) {
    // 添加实验性警告
    console.warn('⚠️ 统一发件人是实验性功能，可能导致 SPF/DKIM 验证失败或邮件进入垃圾箱');
    
    if (!config.unifiedSender.fromEmail) {
      errors.push('统一发件人启用时，fromEmail 不能为空');
    } else if (!isValidEmail(config.unifiedSender.fromEmail)) {
      errors.push('统一发件人 fromEmail 格式错误');
    }
    if (config.unifiedSender.replyToEmail && !isValidEmail(config.unifiedSender.replyToEmail)) {
      errors.push('统一发件人 replyToEmail 格式错误');
    }
  }

  // 验证 DSN 配置
  if (config.dsn?.enabled) {
    // DSN 回调地址需要配置（通常通过 webhook 接收）
    // 这里只是警告，不阻止保存
  }

  if (config.resend?.enabled) {
    if (!config.resend.apiKey) errors.push('Resend apiKey 不能为空');
    if (!config.resend.fromEmail) {
      errors.push('Resend fromEmail 不能为空');
    } else if (!isValidEmail(config.resend.fromEmail)) {
      errors.push('Resend fromEmail 格式错误');
    }
  }

  if (config.graph?.enabled) {
    if (!config.graph.tenantId) errors.push('Graph tenantId 不能为空');
    if (!config.graph.clientId) errors.push('Graph clientId 不能为空');
    if (!config.graph.clientSecret) errors.push('Graph clientSecret 不能为空');
    if (!config.graph.fromEmail) {
      errors.push('Graph fromEmail 不能为空');
    } else if (!isValidEmail(config.graph.fromEmail)) {
      errors.push('Graph fromEmail 格式错误');
    }
  }

  if (!Array.isArray(config.smtps)) {
    errors.push('smtps 必须是数组');
  } else {
    config.smtps.forEach((smtp, idx) => {
      if (!smtp.host) errors.push(`SMTP[${idx}] host 不能为空`);
      if (!smtp.user) errors.push(`SMTP[${idx}] user 不能为空`);
      if (!smtp.pass) errors.push(`SMTP[${idx}] pass 不能为空`);
      if (smtp.user && !isValidEmail(smtp.user)) {
        errors.push(`SMTP[${idx}] user 邮箱格式错误`);
      }

      const port = Number(smtp.port || 465);
      if (!Number.isInteger(port) || port < 1 || port > 65535) {
        errors.push(`SMTP[${idx}] port 不合法`);
      }

      // 验证 SMTP 级别的 DSN 配置
      if (smtp.dsn?.enabled) {
        if (smtp.dsn.replyToEmail && !isValidEmail(smtp.dsn.replyToEmail)) {
          errors.push(`SMTP[${idx}] dsn.replyToEmail 格式错误`);
        }
      }
    });
  }

  return errors;
}

export function normalizeConfig(input = {}) {
  return {
    // ==========================================
    // 统一发件人配置（实验性功能，默认关闭）
    // ⚠️ 警告：可能导致 SPF/DKIM 验证失败或邮件进入垃圾箱
    // ==========================================
    unifiedSender: {
      enabled: input?.unifiedSender?.enabled === true, // 默认关闭
      fromEmail: String(input?.unifiedSender?.fromEmail || '').trim(),
      fromName: String(input?.unifiedSender?.fromName || '').trim(),
      // Reply-To 配置：解决统一发件人的回信问题
      replyToSmtpAccount: input?.unifiedSender?.replyToSmtpAccount !== false, // 默认启用
      replyToEmail: String(input?.unifiedSender?.replyToEmail || '').trim(),
      replyToName: String(input?.unifiedSender?.replyToName || '').trim()
    },
    // 全局 DSN 配置
    dsn: {
      enabled: input?.dsn?.enabled === true,
      returnHeaders: input?.dsn?.returnHeaders !== false,
      returnFull: input?.dsn?.returnFull === true,
      notifyOnSuccess: input?.dsn?.notifyOnSuccess === true,
      notifyOnFailure: input?.dsn?.notifyOnFailure !== false, // 默认通知失败
      notifyOnDelay: input?.dsn?.notifyOnDelay === true,
      // 支持原始格式
      RET: input?.dsn?.RET || null,
      NOTIFY: input?.dsn?.NOTIFY || null
    },
    // ==========================================
    // 信誉保护策略（新增）
    // 目标：让发送行为更像低频、稳定、合理的业务邮件
    // ==========================================
    reputationProtection: {
      enabled: input?.reputationProtection?.enabled !== false,
      // SMTP 账号级别的限速
      defaultPerMinuteLimit: Number(input?.reputationProtection?.defaultPerMinuteLimit || 10),
      defaultPerHourLimit: Number(input?.reputationProtection?.defaultPerHourLimit || 60),
      defaultMinIntervalSeconds: Number(input?.reputationProtection?.defaultMinIntervalSeconds || 3),
      // 预热机制
      warmupEnabled: input?.reputationProtection?.warmupEnabled !== false,
      // 收件域节流
      domainThrottleEnabled: input?.reputationProtection?.domainThrottleEnabled !== false,
      // 发送节奏抖动（避免规则化 burst）
      enableJitter: input?.reputationProtection?.enableJitter !== false,
      // 基于信誉评分的延迟
      enableDelays: input?.reputationProtection?.enableDelays !== false,
      // 低信誉阈值
      lowReputationThreshold: Number(input?.reputationProtection?.lowReputationThreshold || 30)
    },
    // ==========================================
    // 内容策略（新增）
    // 目标：防止邮件内容被判定为垃圾邮件
    // ==========================================
    contentPolicy: {
      // 强制生成 text 版本（强烈推荐）
      forceTextVersion: input?.contentPolicy?.forceTextVersion !== false,
      // 拦截高风险内容
      blockHighRisk: input?.contentPolicy?.blockHighRisk !== false,
      // 内容风险检查
      enableRiskCheck: input?.contentPolicy?.enableRiskCheck !== false,
      // 禁止的邮件类型（营销类）
      blockedTypes: Array.isArray(input?.contentPolicy?.blockedTypes) 
        ? input.contentPolicy.blockedTypes 
        : ['marketing'],
      // 最大链接数
      maxLinks: Number(input?.contentPolicy?.maxLinks || 5),
      // 最大图片数
      maxImages: Number(input?.contentPolicy?.maxImages || 3)
    },
    notificationPolicies: {
      enabled: input?.notificationPolicies?.enabled !== false,
      bySeverity: {
        critical: normalizePolicy(input?.notificationPolicies?.bySeverity?.critical, {
          mode: 'realtime',
          intervalMinutes: 0,
          aggregate: false
        }),
        warning: normalizePolicy(input?.notificationPolicies?.bySeverity?.warning, {
          mode: 'digest',
          intervalMinutes: 5,
          aggregate: true
        }),
        info: normalizePolicy(input?.notificationPolicies?.bySeverity?.info, {
          mode: 'digest',
          intervalMinutes: 30,
          aggregate: true
        })
      },
      byType: {
        bounced_10m: normalizePolicy(input?.notificationPolicies?.byType?.bounced_10m, null),
        complained_10m: normalizePolicy(input?.notificationPolicies?.byType?.complained_10m, null),
        dlq_10m: normalizePolicy(input?.notificationPolicies?.byType?.dlq_10m, null),
        avg_attempts_10m: normalizePolicy(input?.notificationPolicies?.byType?.avg_attempts_10m, null),
        provider_success_rate_resend: normalizePolicy(input?.notificationPolicies?.byType?.provider_success_rate_resend, null),
        provider_success_rate_graph: normalizePolicy(input?.notificationPolicies?.byType?.provider_success_rate_graph, null),
        provider_success_rate_smtp: normalizePolicy(input?.notificationPolicies?.byType?.provider_success_rate_smtp, null),
        resolved: normalizePolicy(input?.notificationPolicies?.byType?.resolved, {
          mode: 'realtime',
          intervalMinutes: 0,
          aggregate: false
        })
      }
    },
    userLogDelivery: {
      enabled: input?.userLogDelivery?.enabled === true,
      channels: {
        webhook: {
          enabled: input?.userLogDelivery?.channels?.webhook?.enabled === true,
          url: String(input?.userLogDelivery?.channels?.webhook?.url || '').trim(),
          secret: String(input?.userLogDelivery?.channels?.webhook?.secret || '').trim()
        },
        email: {
          enabled: input?.userLogDelivery?.channels?.email?.enabled === true,
          to: String(input?.userLogDelivery?.channels?.email?.to || '').trim()
        }
      },
      frequency: {
        mode: String(input?.userLogDelivery?.frequency?.mode || 'disabled').trim(),
        intervalMinutes: Number(input?.userLogDelivery?.frequency?.intervalMinutes || 60)
      },
      filters: {
        levels: Array.isArray(input?.userLogDelivery?.filters?.levels)
          ? input.userLogDelivery.filters.levels.map(x => String(x))
          : ['info', 'warning', 'error'],
        eventTypes: Array.isArray(input?.userLogDelivery?.filters?.eventTypes)
          ? input.userLogDelivery.filters.eventTypes.map(x => String(x))
          : []
      }
    },
    alerts: {
      enabled: input?.alerts?.enabled === true,
      channels: {
        webhook: {
          enabled: input?.alerts?.channels?.webhook?.enabled === true,
          url: String(input?.alerts?.channels?.webhook?.url || '').trim(),
          secret: String(input?.alerts?.channels?.webhook?.secret || '').trim(),
          template: String(input?.alerts?.channels?.webhook?.template || 'default').trim()
        },
        email: {
          enabled: input?.alerts?.channels?.email?.enabled === true,
          to: String(input?.alerts?.channels?.email?.to || '').trim()
        },
        opsWebhook: {
          enabled: input?.alerts?.channels?.opsWebhook?.enabled === true,
          url: String(input?.alerts?.channels?.opsWebhook?.url || '').trim(),
          secret: String(input?.alerts?.channels?.opsWebhook?.secret || '').trim(),
          template: String(input?.alerts?.channels?.opsWebhook?.template || '').trim()
        },
        restfulApi: {
          enabled: input?.alerts?.channels?.restfulApi?.enabled === true,
          url: String(input?.alerts?.channels?.restfulApi?.url || '').trim(),
          method: String(input?.alerts?.channels?.restfulApi?.method || 'POST').trim().toUpperCase(),
          headersJson: String(input?.alerts?.channels?.restfulApi?.headersJson || '').trim(),
          bodyTemplate: String(input?.alerts?.channels?.restfulApi?.bodyTemplate || '').trim()
        }
      },
      rules: {
        bounced10m: Number(input?.alerts?.rules?.bounced10m || 20),
        dlq10m: Number(input?.alerts?.rules?.dlq10m || 10),
        complained10m: Number(input?.alerts?.rules?.complained10m || 1),
        providerSuccessRate10m: Number(input?.alerts?.rules?.providerSuccessRate10m || 80),
        avgAttempts10m: Number(input?.alerts?.rules?.avgAttempts10m || 2)
      },
      cooldownMinutes: Number(input?.alerts?.cooldownMinutes || 10)
    }, 
    strategy: {
      priorities: input?.strategy?.priorities || {
        resend: 10,
        graph: 20,
        smtp: 30
      }
    },
    storage: {
      saveRawPayloads: input?.storage?.saveRawPayloads === true,
      saveMailBodyToR2: input?.storage?.saveMailBodyToR2 === true,
      rawRetentionDays: Number(input?.storage?.rawRetentionDays || 30)
    },
    logpush: {
      enabled: input?.logpush?.enabled === true,
      endpoint: String(input?.logpush?.endpoint || '').trim(),
      apiKey: String(input?.logpush?.apiKey || '').trim(),
      sampleRate: Number(input?.logpush?.sampleRate || 1)
    },
    resend: {
      enabled: input?.resend?.enabled !== false,
      apiKey: String(input?.resend?.apiKey || '').trim(),
      fromEmail: String(input?.resend?.fromEmail || '').trim()
    },
    graph: {
      enabled: input?.graph?.enabled !== false,
      tenantId: String(input?.graph?.tenantId || '').trim(),
      clientId: String(input?.graph?.clientId || '').trim(),
      clientSecret: String(input?.graph?.clientSecret || '').trim(),
      fromEmail: String(input?.graph?.fromEmail || '').trim()
    },
    smtps: Array.isArray(input?.smtps)
      ? input.smtps.map((smtp, idx) => ({
          // 基础配置
          id: String(smtp?.id || `smtp-${idx + 1}`),
          name: String(smtp?.name || '').trim(),
          host: String(smtp?.host || '').trim(),
          port: Number(smtp?.port) || 465,
          user: String(smtp?.user || '').trim(),
          pass: String(smtp?.pass || '').trim(),
          secure: smtp?.secure !== false,
          startTls: smtp?.startTls === true,
          // 负载均衡
          priority: Number(smtp?.priority) || 100,
          weight: Number(smtp?.weight) || 0,
          dailyLimit: Number(smtp?.dailyLimit) || 0,
          // ==========================================
          // 风控配置（新增）
          // ==========================================
          // 分钟级限速
          perMinuteLimit: Number(smtp?.perMinuteLimit) || 10,
          // 小时级限速
          perHourLimit: Number(smtp?.perHourLimit) || 60,
          // 最小发送间隔（秒）
          minIntervalSeconds: Number(smtp?.minIntervalSeconds) || 3,
          // 突发限制
          burstLimit: Number(smtp?.burstLimit) || 3,
          // 预热配置
          warmupEnabled: smtp?.warmupEnabled !== false,
          createdAt: smtp?.createdAt || Date.now(),
          // 熔断配置
          breakerThreshold: Number(smtp?.breakerThreshold) || 3,
          breakerCooldownMinutes: Number(smtp?.breakerCooldownMinutes) || 5,
          // DSN 配置
          dsn: smtp?.dsn || null
        }))
      : []
  };
}

export function defaultConfigFromEnv(env) {
  return {
    notificationPolicies: {
      enabled: true,
      bySeverity: {
        critical: { mode: 'realtime', intervalMinutes: 0, aggregate: false },
        warning: { mode: 'digest', intervalMinutes: 5, aggregate: true },
        info: { mode: 'digest', intervalMinutes: 30, aggregate: true }
      },
      byType: {
        resolved: { mode: 'realtime', intervalMinutes: 0, aggregate: false }
      }
    },

    userLogDelivery: {
      enabled: false,
      channels: {
        webhook: { enabled: false, url: '', secret: '' },
        email: { enabled: false, to: '' }
      },
      frequency: {
        mode: 'disabled', // disabled | realtime | digest
        intervalMinutes: 60
      },
      filters: {
        levels: ['info', 'warning', 'error'],
        eventTypes: []
      }
    },
    alerts: {
      enabled: false,
      channels: {
        webhook: {
          enabled: false,
          url: '',
          secret: '',
          template: 'default'
        },
        email: {
          enabled: false,
          to: ''
        },
        opsWebhook: {
          enabled: false,
          url: '',
          secret: '',
          template: ''
        },
        restfulApi: {
          enabled: false,
          url: '',
          method: 'POST',
          headersJson: '',
          bodyTemplate: ''
        }
      },
      rules: {
        bounced10m: 20,
        dlq10m: 10,
        complained10m: 1,
        providerSuccessRate10m: 80,
        avgAttempts10m: 2
      },
      cooldownMinutes: 10
    },
    strategy: {
      priorities: {
        resend: 10,
        graph: 20,
        smtp: 30
      }
    },
    storage: {
      saveRawPayloads: false,
      saveMailBodyToR2: false,
      rawRetentionDays: 30
    },
    logpush: {
      enabled: false,
      endpoint: '',
      apiKey: ''
      ,
      sampleRate: 1
    },
    resend: {
      enabled: true,
      apiKey: env.RESEND_API_KEY || '',
      fromEmail: env.RESEND_FROM_EMAIL || ''
    },
    graph: {
      enabled: true,
      tenantId: env.MS_TENANT_ID || '',
      clientId: env.MS_CLIENT_ID || '',
      clientSecret: env.MS_CLIENT_SECRET || '',
      fromEmail: env.MS_FROM_EMAIL || ''
    },
    smtps: env.SMTP_HOST
      ? [
          {
            id: 'default-smtp',
            name: '默认 SMTP',
            host: env.SMTP_HOST,
            port: 465,
            user: env.SMTP_USER || '',
            pass: env.SMTP_PASS || '',
            secure: true,
            startTls: false,
            priority: 100,
            weight: 0,
            dailyLimit: 0
          }
        ]
      : [],
    smtpStrategy: {
      useWeightedSelection: false
    },
    smtpDailyLimit: 0
  };
}

function normalizePolicy(input, fallback = null) {
  if (!input && !fallback) return null;
  const base = input || fallback || {};
  return {
    mode: String(base.mode || 'digest').trim(), // realtime | digest | disabled
    intervalMinutes: Number(base.intervalMinutes || 0),
    aggregate: base.aggregate !== false
  };
}

