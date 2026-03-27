CREATE TABLE IF NOT EXISTS app_config (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS alert_records (
  alert_id TEXT PRIMARY KEY,
  alert_type TEXT NOT NULL,
  severity TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  dedupe_key TEXT NOT NULL,
  status TEXT NOT NULL,
  payload_json TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_alert_records_created_at ON alert_records(created_at);
CREATE INDEX IF NOT EXISTS idx_alert_records_type ON alert_records(alert_type);
CREATE INDEX IF NOT EXISTS idx_alert_records_status ON alert_records(status);
CREATE INDEX IF NOT EXISTS idx_alert_records_dedupe_key ON alert_records(dedupe_key);

CREATE TABLE IF NOT EXISTS alert_incidents (
  incident_id TEXT PRIMARY KEY,
  dedupe_key TEXT NOT NULL UNIQUE,
  alert_type TEXT NOT NULL,
  severity TEXT NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL,
  first_triggered_at INTEGER NOT NULL,
  last_triggered_at INTEGER NOT NULL,
  resolved_at INTEGER,
  last_payload_json TEXT
);

CREATE INDEX IF NOT EXISTS idx_alert_incidents_status ON alert_incidents(status);
CREATE INDEX IF NOT EXISTS idx_alert_incidents_type ON alert_incidents(alert_type);
CREATE INDEX IF NOT EXISTS idx_alert_incidents_last_triggered_at ON alert_incidents(last_triggered_at);

CREATE TABLE IF NOT EXISTS notification_queue (
  queue_id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL,
  dedupe_group TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL,
  available_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_notification_queue_status ON notification_queue(status);
CREATE INDEX IF NOT EXISTS idx_notification_queue_category ON notification_queue(category);
CREATE INDEX IF NOT EXISTS idx_notification_queue_available_at ON notification_queue(available_at);

CREATE TABLE IF NOT EXISTS messages (
  request_id TEXT PRIMARY KEY,
  idempotency_key TEXT,
  message_id TEXT,
  provider TEXT,
  to_email TEXT,
  subject TEXT,
  body_hash TEXT,
  status TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_messages_message_id ON messages(message_id);
CREATE INDEX IF NOT EXISTS idx_messages_to_email ON messages(to_email);
CREATE INDEX IF NOT EXISTS idx_messages_status ON messages(status);
CREATE INDEX IF NOT EXISTS idx_messages_created_at ON messages(created_at);

CREATE TABLE IF NOT EXISTS delivery_events (
  event_id TEXT PRIMARY KEY,
  request_id TEXT,
  message_id TEXT,
  idempotency_key TEXT,
  provider TEXT,
  status TEXT,
  to_email TEXT,
  subject TEXT,
  reason_short TEXT,
  raw_r2_key TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_delivery_events_message_id ON delivery_events(message_id);
CREATE INDEX IF NOT EXISTS idx_delivery_events_request_id ON delivery_events(request_id);
CREATE INDEX IF NOT EXISTS idx_delivery_events_status ON delivery_events(status);
CREATE INDEX IF NOT EXISTS idx_delivery_events_created_at ON delivery_events(created_at);

CREATE TABLE IF NOT EXISTS delivery_latest (
  message_id TEXT PRIMARY KEY,
  request_id TEXT,
  provider TEXT,
  status TEXT,
  to_email TEXT,
  subject TEXT,
  reason_short TEXT,
  raw_r2_key TEXT,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_delivery_latest_status ON delivery_latest(status);
CREATE INDEX IF NOT EXISTS idx_delivery_latest_updated_at ON delivery_latest(updated_at);

CREATE TABLE IF NOT EXISTS dlq_records (
  request_id TEXT PRIMARY KEY,
  idempotency_key TEXT,
  to_email TEXT,
  subject TEXT,
  reason_short TEXT,
  provider_attempts_json TEXT,
  body_r2_key TEXT,
  raw_r2_key TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_dlq_created_at ON dlq_records(created_at);

CREATE TABLE IF NOT EXISTS replay_records (
  replay_request_id TEXT PRIMARY KEY,
  original_request_id TEXT,
  to_email TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_replay_original_request_id ON replay_records(original_request_id);

-- 配置变更审计日志表
CREATE TABLE IF NOT EXISTS config_audit_log (
  audit_id TEXT PRIMARY KEY,
  request_id TEXT,
  auth_method TEXT,
  changes_json TEXT,
  old_summary_json TEXT,
  new_summary_json TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_config_audit_log_created_at ON config_audit_log(created_at);
CREATE INDEX IF NOT EXISTS idx_config_audit_log_request_id ON config_audit_log(request_id);

-- 配置备份表（用于版本管理和回滚）
CREATE TABLE IF NOT EXISTS config_backups (
  backup_id TEXT PRIMARY KEY,
  version TEXT NOT NULL,
  config_json TEXT NOT NULL,
  summary_json TEXT,
  source TEXT,              -- manual, auto, remote_sync
  trigger_by TEXT,          -- 触发者（管理员标识）
  change_description TEXT,  -- 变更描述
  is_current INTEGER DEFAULT 0,  -- 是否当前版本
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_config_backups_created_at ON config_backups(created_at);
CREATE INDEX IF NOT EXISTS idx_config_backups_version ON config_backups(version);
CREATE INDEX IF NOT EXISTS idx_config_backups_is_current ON config_backups(is_current);

-- 系统监控指标快照表（用于时间序列分析）
CREATE TABLE IF NOT EXISTS metrics_snapshots (
  snapshot_id TEXT PRIMARY KEY,
  metric_type TEXT NOT NULL,
  metric_name TEXT NOT NULL,
  value REAL NOT NULL,
  labels_json TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_metrics_snapshots_type_name ON metrics_snapshots(metric_type, metric_name);
CREATE INDEX IF NOT EXISTS idx_metrics_snapshots_created_at ON metrics_snapshots(created_at);

-- SMTP 错误日志表（用于错误持久化、监控和风险评分）
CREATE TABLE IF NOT EXISTS smtp_error_logs (
  error_id TEXT PRIMARY KEY,
  smtp_id TEXT NOT NULL,
  smtp_name TEXT,
  request_id TEXT,
  to_email TEXT,
  error_code TEXT,
  error_type TEXT,           -- 错误类型：auth, connect, timeout, policy, content_blocked, unknown
  error_message TEXT,
  error_detail TEXT,         -- 详细错误信息（JSON）
  phase TEXT,                -- 阶段：connect, auth, send, unknown
  severity TEXT,             -- 严重程度：low, medium, high, critical
  breaker_impact INTEGER,    -- 是否触发熔断：0=否，1=是
  retryable INTEGER,         -- 是否可重试：0=否，1=是
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_smtp_error_logs_smtp_id_created_at ON smtp_error_logs(smtp_id, created_at);
CREATE INDEX IF NOT EXISTS idx_smtp_error_logs_error_type ON smtp_error_logs(error_type);
CREATE INDEX IF NOT EXISTS idx_smtp_error_logs_error_code ON smtp_error_logs(error_code);
CREATE INDEX IF NOT EXISTS idx_smtp_error_logs_created_at ON smtp_error_logs(created_at);

-- SMTP 健康度快照表（用于风险评分历史）
CREATE TABLE IF NOT EXISTS smtp_health_snapshots (
  snapshot_id TEXT PRIMARY KEY,
  smtp_id TEXT NOT NULL,
  smtp_name TEXT,
  health_score INTEGER NOT NULL,    -- 健康度分数 (0-100)
  risk_level TEXT,                   -- 风险等级：low, medium, high, critical
  reputation_score INTEGER,
  error_rate_1h REAL,               -- 最近1小时错误率
  error_rate_24h REAL,              -- 最近24小时错误率
  success_count_24h INTEGER,
  error_count_24h INTEGER,
  breaker_triggers INTEGER,         -- 熔断触发次数
  warmup_stage INTEGER,             -- 预热阶段
  risk_factors_json TEXT,           -- 风险因子详情
  recommendation TEXT,              -- 建议动作
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_smtp_health_snapshots_smtp_id_created_at ON smtp_health_snapshots(smtp_id, created_at);
CREATE INDEX IF NOT EXISTS idx_smtp_health_snapshots_risk_level ON smtp_health_snapshots(risk_level);
