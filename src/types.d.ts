/**
 * Cloudflare Workers 类型定义
 * 
 * 参考: https://developers.cloudflare.com/workers/runtime-apis/
 */

// ============================================
// 环境绑定接口
// ============================================

export interface Env {
  // 环境标识
  ENV: 'development' | 'staging' | 'production';
  
  // 机密配置（需要通过 wrangler secret 设置）
  ADMIN_SECRET?: string;
  SEND_API_KEY?: string;
  
  // Resend 配置
  RESEND_API_KEY?: string;
  RESEND_FROM_EMAIL?: string;
  
  // Microsoft Graph 配置
  MS_TENANT_ID?: string;
  MS_CLIENT_ID?: string;
  MS_CLIENT_SECRET?: string;
  MS_FROM_EMAIL?: string;
  
  // SMTP 配置（可选）
  SMTP_HOST?: string;
  SMTP_USER?: string;
  SMTP_PASS?: string;
  
  // KV 命名空间绑定
  EMAIL_KV: KVNamespace;
  MAIL_META_KV: KVNamespace;
  
  // D1 数据库绑定
  MAIL_DB: D1Database;
  
  // R2 存储桶绑定
  MAIL_RAW_BUCKET: R2Bucket;
  
  // Queue 绑定
  MAIL_QUEUE: Queue<MailJob>;
}

// ============================================
// 队列消息类型
// ============================================

export interface MailJob {
  requestId: string;
  idempotencyKey: string;
  createdAt: number;
  attempt: number;
  providerAttempts: Record<string, number>;
  to: string;
  subject: string;
  body: string;
  text?: string;
  meta: {
    ip: string;
    userAgent: string;
    apiKeyHash: string;
  };
}

// ============================================
// 配置类型
// ============================================

export interface MailConfig {
  // 统一发件人配置
  unifiedSender: {
    enabled: boolean;
    fromEmail: string;
    fromName: string;
    replyToSmtpAccount: boolean;
    replyToEmail: string;
    replyToName: string;
  };
  
  // DSN 配置
  dsn: {
    enabled: boolean;
    returnHeaders: boolean;
    returnFull: boolean;
    notifyOnSuccess: boolean;
    notifyOnFailure: boolean;
    notifyOnDelay: boolean;
    RET: DsnRetConfig | null;
    NOTIFY: DsnNotifyConfig | null;
  };
  
  // 信誉保护策略
  reputationProtection: {
    enabled: boolean;
    defaultPerMinuteLimit: number;
    defaultPerHourLimit: number;
    defaultMinIntervalSeconds: number;
    warmupEnabled: boolean;
    domainThrottleEnabled: boolean;
    enableJitter: boolean;
    enableDelays: boolean;
    lowReputationThreshold: number;
  };
  
  // 内容策略
  contentPolicy: {
    forceTextVersion: boolean;
    blockHighRisk: boolean;
    enableRiskCheck: boolean;
    blockedTypes: string[];
    maxLinks: number;
    maxImages: number;
  };
  
  // 通知策略
  notificationPolicies: NotificationPolicies;
  
  // 用户日志投递
  userLogDelivery: UserLogDelivery;
  
  // 告警配置
  alerts: AlertConfig;
  
  // 发送策略
  strategy: {
    priorities: {
      resend: number;
      graph: number;
      smtp: number;
    };
  };
  
  // 存储配置
  storage: {
    saveRawPayloads: boolean;
    saveMailBodyToR2: boolean;
    rawRetentionDays: number;
  };
  
  // 日志推送
  logpush: {
    enabled: boolean;
    endpoint: string;
    apiKey: string;
    sampleRate: number;
  };
  
  // Resend 配置
  resend: {
    enabled: boolean;
    apiKey: string;
    fromEmail: string;
  };
  
  // Microsoft Graph 配置
  graph: {
    enabled: boolean;
    tenantId: string;
    clientId: string;
    clientSecret: string;
    fromEmail: string;
  };
  
  // SMTP 配置列表
  smtps: SmtpConfig[];
}

export interface SmtpConfig {
  id: string;
  name: string;
  host: string;
  port: number;
  user: string;
  pass: string;
  secure: boolean;
  startTls: boolean;
  priority: number;
  weight: number;
  dailyLimit: number;
  perMinuteLimit: number;
  perHourLimit: number;
  minIntervalSeconds: number;
  burstLimit: number;
  warmupEnabled: boolean;
  createdAt: number;
  breakerThreshold: number;
  breakerCooldownMinutes: number;
  dsn: DsnConfig | null;
}

export interface DsnConfig {
  enabled: boolean;
  returnHeaders?: boolean;
  returnFull?: boolean;
  notifyOnSuccess?: boolean;
  notifyOnFailure?: boolean;
  notifyOnDelay?: boolean;
  RET?: DsnRetConfig;
  NOTIFY?: DsnNotifyConfig;
}

export interface DsnRetConfig {
  HEADERS?: boolean;
  FULL?: boolean;
}

export interface DsnNotifyConfig {
  SUCCESS?: boolean;
  FAILURE?: boolean;
  DELAY?: boolean;
}

// ============================================
// 通知和告警类型
// ============================================

export interface NotificationPolicies {
  enabled: boolean;
  bySeverity: {
    critical: NotificationPolicy;
    warning: NotificationPolicy;
    info: NotificationPolicy;
  };
  byType: Record<string, NotificationPolicy | null>;
}

export interface NotificationPolicy {
  mode: 'realtime' | 'digest' | 'disabled';
  intervalMinutes: number;
  aggregate: boolean;
}

export interface UserLogDelivery {
  enabled: boolean;
  channels: {
    webhook: {
      enabled: boolean;
      url: string;
      secret: string;
    };
    email: {
      enabled: boolean;
      to: string;
    };
  };
  frequency: {
    mode: 'disabled' | 'realtime' | 'digest';
    intervalMinutes: number;
  };
  filters: {
    levels: string[];
    eventTypes: string[];
  };
}

export interface AlertConfig {
  enabled: boolean;
  channels: {
    webhook: AlertWebhookChannel;
    email: AlertEmailChannel;
    opsWebhook: AlertWebhookChannel;
    restfulApi: AlertRestfulApiChannel;
  };
  rules: {
    bounced10m: number;
    dlq10m: number;
    complained10m: number;
    providerSuccessRate10m: number;
    avgAttempts10m: number;
  };
  cooldownMinutes: number;
}

export interface AlertWebhookChannel {
  enabled: boolean;
  url: string;
  secret: string;
  template: string;
}

export interface AlertEmailChannel {
  enabled: boolean;
  to: string;
}

export interface AlertRestfulApiChannel {
  enabled: boolean;
  url: string;
  method: string;
  headersJson: string;
  bodyTemplate: string;
}

// ============================================
// 投递记录类型
// ============================================

export interface DeliveryEvent {
  eventId: string;
  provider: string;
  messageId: string;
  requestId: string;
  idempotencyKey: string;
  to: string;
  subject: string;
  status: 'sent' | 'delivered' | 'bounced' | 'complained' | 'deferred' | 'failed' | 'unknown';
  reason: string;
  raw: unknown;
  rawR2Key?: string;
  createdAt: number;
}

export interface DlqRecord {
  requestId: string;
  idempotencyKey: string;
  to: string;
  subject: string;
  reason: string;
  providerAttempts: Record<string, number>;
  bodyR2Key?: string;
  rawR2Key?: string;
  createdAt: number;
}

// ============================================
// 提供者结果类型
// ============================================

export interface ProviderResult {
  provider: 'resend' | 'graph' | 'smtp';
  id?: string;
  smtpId?: string;
  smtpName?: string;
}

// ============================================
// 处理器函数类型
// ============================================

export type RouteHandler = (
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  requestId: string,
  params?: Record<string, string>
) => Promise<Response>;

export type QueueHandler = (
  batch: MessageBatch<MailJob>,
  env: Env,
  ctx: ExecutionContext
) => Promise<void>;

// ============================================
// 扩展全局类型
// ============================================

declare global {
  interface Queue<T = unknown> {
    send(message: T): Promise<void>;
    sendBatch(messages: T[]): Promise<void>;
  }
  
  interface MessageBatch<T = unknown> {
    queue: string;
    messages: Message<T>[];
    retryAll(): void;
    ackAll(): void;
  }
  
  interface Message<T = unknown> {
    id: string;
    timestamp: Date;
    body: T;
    attempts: number;
    ack(): void;
    retry(options?: { delaySeconds?: number }): void;
  }
}

export {};
