import { authenticateAdmin } from '../lib/auth.js';
import { getConfigCached, saveConfig } from '../lib/cache.js';
import { validateConfigPayload, normalizeConfig } from '../lib/config.js';
import { json } from '../lib/response.js';
import { httpError } from '../lib/errors.js';
import { serveAdminPage } from '../ui/admin-page.js';
import { logInfo } from '../lib/logger.js';
import { d1Exec } from '../lib/d1.js';
import { createConfigBackup } from '../lib/config-backup.js';

export async function handleAdminPage(request, env) {
  authenticateAdmin(request, env);
  return serveAdminPage();
}

export async function handleGetConfig(request, env, ctx) {
  authenticateAdmin(request, env);
  const config = await getConfigCached(env, ctx);
  return json(config);
}

export async function handleSaveConfig(request, env, ctx, requestId) {
  const authResult = authenticateAdmin(request, env);

  let body;
  try {
    body = await request.json();
  } catch {
    throw httpError(400, 'invalid_json', '配置 JSON 格式错误');
  }

  const errors = validateConfigPayload(body);
  if (errors.length) {
    throw httpError(400, 'invalid_config', '配置校验失败', JSON.stringify(errors));
  }

  // 获取变更前的配置用于审计和备份
  const oldConfig = await getConfigCached(env, ctx);
  const normalized = normalizeConfig(body);
  
  // 在保存前自动备份旧配置
  ctx.waitUntil(
    createConfigBackup(env, oldConfig, {
      source: 'auto',
      triggerBy: authResult.method || 'admin',
      changeDescription: '保存配置前自动备份'
    })
  );
  
  // 记录配置变更审计日志到数据库
  const auditId = crypto.randomUUID();
  const changes = computeConfigDiff(oldConfig, normalized);
  
  ctx.waitUntil(
    saveConfigAuditLog(env, {
      auditId,
      requestId,
      authMethod: authResult.method,
      changes,
      oldConfigSummary: extractConfigSummary(oldConfig),
      newConfigSummary: extractConfigSummary(normalized)
    })
  );

  await saveConfig(env, ctx, normalized);

  ctx.waitUntil(
    logInfo(env, {
      type: 'config_saved',
      requestId,
      auditId,
      changeCount: changes.length,
      ts: Date.now()
    })
  );

  return json({
    success: true,
    requestId,
    auditId,
    message: '配置已保存并生效',
    changes: changes.length
  });
}

/**
 * 保存配置变更审计日志到数据库
 */
async function saveConfigAuditLog(env, data) {
  try {
    await d1Exec(
      env.MAIL_DB,
      `INSERT INTO config_audit_log
        (audit_id, request_id, auth_method, changes_json, old_summary_json, new_summary_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        data.auditId,
        data.requestId,
        data.authMethod,
        JSON.stringify(data.changes),
        JSON.stringify(data.oldConfigSummary),
        JSON.stringify(data.newConfigSummary),
        Date.now()
      ]
    );
  } catch (error) {
    // 审计日志失败不应影响主流程，但记录错误
    console.error('Failed to save config audit log:', error);
  }
}

/**
 * 计算配置变更差异
 */
function computeConfigDiff(oldConfig, newConfig) {
  const changes = [];
  
  // 检查 SMTP 变更
  const oldSmtpIds = new Set((oldConfig.smtps || []).map(s => s.id));
  const newSmtpIds = new Set((newConfig.smtps || []).map(s => s.id));
  
  // 新增的 SMTP
  for (const id of newSmtpIds) {
    if (!oldSmtpIds.has(id)) {
      changes.push({ type: 'smtp_added', id });
    }
  }
  
  // 删除的 SMTP
  for (const id of oldSmtpIds) {
    if (!newSmtpIds.has(id)) {
      changes.push({ type: 'smtp_removed', id });
    }
  }
  
  // 检查 Resend 配置变更
  if (oldConfig.resend?.enabled !== newConfig.resend?.enabled) {
    changes.push({ type: 'resend_enabled', from: oldConfig.resend?.enabled, to: newConfig.resend?.enabled });
  }
  
  // 检查 Graph 配置变更
  if (oldConfig.graph?.enabled !== newConfig.graph?.enabled) {
    changes.push({ type: 'graph_enabled', from: oldConfig.graph?.enabled, to: newConfig.graph?.enabled });
  }
  
  // 检查告警配置变更
  if (oldConfig.alerts?.enabled !== newConfig.alerts?.enabled) {
    changes.push({ type: 'alerts_enabled', from: oldConfig.alerts?.enabled, to: newConfig.alerts?.enabled });
  }
  
  return changes;
}

/**
 * 提取配置摘要（用于审计日志，避免记录敏感信息）
 */
function extractConfigSummary(config) {
  return {
    smtpCount: (config.smtps || []).length,
    smtpIds: (config.smtps || []).map(s => s.id),
    resendEnabled: config.resend?.enabled || false,
    graphEnabled: config.graph?.enabled || false,
    alertsEnabled: config.alerts?.enabled || false,
    strategyPriorities: config.strategy?.priorities
  };
}