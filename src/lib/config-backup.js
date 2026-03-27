/**
 * 配置备份服务
 * 
 * 提供：
 * 1. 配置版本管理
 * 2. 自动备份（保存前）
 * 3. 版本回滚
 * 4. 版本历史查询
 */

import { generateId } from './utils.js';

const MAX_BACKUPS = 50; // 最多保留的备份数量

/**
 * 生成配置版本号
 */
function generateVersion() {
  const now = new Date();
  return `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;
}

/**
 * 生成配置摘要（用于快速预览）
 */
function generateConfigSummary(config) {
  return {
    smtpCount: config?.smtps?.length || 0,
    smtpNames: (config?.smtps || []).map(s => s.name || s.host).slice(0, 5),
    hasResend: !!config?.resend?.enabled,
    hasGraph: !!config?.graph?.enabled,
    alertsEnabled: config?.alerts?.enabled || false,
    reputationProtectionEnabled: config?.reputationProtection?.enabled || false,
    unifiedSenderEnabled: config?.unifiedSender?.enabled || false
  };
}

/**
 * 创建配置备份
 */
export async function createConfigBackup(env, config, options = {}) {
  const { source = 'manual', triggerBy = 'system', changeDescription = '' } = options;
  
  const backupId = generateId('backup');
  const version = generateVersion();
  const createdAt = Date.now();
  const summary = generateConfigSummary(config);
  
  try {
    // 先将当前版本标记为非当前版本
    await env.MAIL_DB.prepare(`
      UPDATE config_backups SET is_current = 0 WHERE is_current = 1
    `).run();
    
    // 插入新备份
    await env.MAIL_DB.prepare(`
      INSERT INTO config_backups (
        backup_id, version, config_json, summary_json, 
        source, trigger_by, change_description, is_current, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
    `).bind(
      backupId, version, JSON.stringify(config), JSON.stringify(summary),
      source, triggerBy, changeDescription, createdAt
    ).run();
    
    // 清理旧备份
    await cleanupOldBackups(env);
    
    return {
      success: true,
      backupId,
      version,
      createdAt,
      summary
    };
  } catch (e) {
    console.error('Failed to create config backup:', e);
    return {
      success: false,
      error: e.message
    };
  }
}

/**
 * 获取备份列表
 */
export async function listConfigBackups(env, options = {}) {
  const { limit = 20, offset = 0 } = options;
  
  try {
    const result = await env.MAIL_DB.prepare(`
      SELECT 
        backup_id, version, summary_json, source, 
        trigger_by, change_description, is_current, created_at
      FROM config_backups 
      ORDER BY created_at DESC 
      LIMIT ? OFFSET ?
    `).bind(limit, offset).all();
    
    const countResult = await env.MAIL_DB.prepare(`
      SELECT COUNT(*) as total FROM config_backups
    `).first();
    
    return {
      success: true,
      items: result.results.map(r => ({
        ...r,
        summary: r.summary_json ? JSON.parse(r.summary_json) : null,
        summary_json: undefined
      })),
      pagination: {
        limit,
        offset,
        total: countResult?.total || 0
      }
    };
  } catch (e) {
    console.error('Failed to list config backups:', e);
    return {
      success: false,
      error: e.message,
      items: []
    };
  }
}

/**
 * 获取特定备份详情
 */
export async function getConfigBackup(env, backupId) {
  try {
    const result = await env.MAIL_DB.prepare(`
      SELECT * FROM config_backups WHERE backup_id = ?
    `).bind(backupId).first();
    
    if (!result) {
      return {
        success: false,
        error: 'Backup not found'
      };
    }
    
    return {
      success: true,
      backup: {
        ...result,
        config: result.config_json ? JSON.parse(result.config_json) : null,
        summary: result.summary_json ? JSON.parse(result.summary_json) : null,
        config_json: undefined,
        summary_json: undefined
      }
    };
  } catch (e) {
    console.error('Failed to get config backup:', e);
    return {
      success: false,
      error: e.message
    };
  }
}

/**
 * 回滚到指定版本
 */
export async function rollbackConfig(env, backupId) {
  try {
    // 获取目标备份
    const backupResult = await getConfigBackup(env, backupId);
    if (!backupResult.success) {
      return backupResult;
    }
    
    const targetBackup = backupResult.backup;
    
    // 获取当前配置
    const currentResult = await env.MAIL_DB.prepare(`
      SELECT * FROM config_backups WHERE is_current = 1 ORDER BY created_at DESC LIMIT 1
    `).first();
    
    // 创建回滚前的备份
    if (currentResult && currentResult.config_json) {
      await createConfigBackup(env, JSON.parse(currentResult.config_json), {
        source: 'auto',
        triggerBy: 'system',
        changeDescription: `回滚前自动备份，目标版本: ${targetBackup.version}`
      });
    }
    
    // 标记目标版本为当前版本
    await env.MAIL_DB.prepare(`
      UPDATE config_backups SET is_current = 0 WHERE is_current = 1
    `).run();
    
    await env.MAIL_DB.prepare(`
      UPDATE config_backups SET is_current = 1 WHERE backup_id = ?
    `).bind(backupId).run();
    
    return {
      success: true,
      message: `已回滚到版本 ${targetBackup.version}`,
      config: targetBackup.config,
      version: targetBackup.version
    };
  } catch (e) {
    console.error('Failed to rollback config:', e);
    return {
      success: false,
      error: e.message
    };
  }
}

/**
 * 获取当前配置
 */
export async function getCurrentConfigBackup(env) {
  try {
    const result = await env.MAIL_DB.prepare(`
      SELECT * FROM config_backups WHERE is_current = 1 ORDER BY created_at DESC LIMIT 1
    `).first();
    
    if (!result) {
      return {
        success: false,
        error: 'No current config found'
      };
    }
    
    return {
      success: true,
      backup: {
        ...result,
        config: result.config_json ? JSON.parse(result.config_json) : null,
        summary: result.summary_json ? JSON.parse(result.summary_json) : null,
        config_json: undefined,
        summary_json: undefined
      }
    };
  } catch (e) {
    console.error('Failed to get current config backup:', e);
    return {
      success: false,
      error: e.message
    };
  }
}

/**
 * 清理旧备份
 */
async function cleanupOldBackups(env) {
  try {
    // 获取需要保留的备份ID（保留最新的 MAX_BACKUPS 个）
    const result = await env.MAIL_DB.prepare(`
      SELECT backup_id FROM config_backups 
      ORDER BY created_at DESC 
      LIMIT ?
    `).bind(MAX_BACKUPS).all();
    
    const keepIds = result.results.map(r => r.backup_id);
    
    if (keepIds.length < MAX_BACKUPS) {
      return; // 不需要清理
    }
    
    // 删除不在保留列表中的备份
    const placeholders = keepIds.map(() => '?').join(',');
    await env.MAIL_DB.prepare(`
      DELETE FROM config_backups WHERE backup_id NOT IN (${placeholders})
    `).bind(...keepIds).run();
  } catch (e) {
    console.error('Failed to cleanup old backups:', e);
  }
}

/**
 * 对比两个配置版本
 */
export async function compareConfigVersions(env, backupId1, backupId2) {
  try {
    const [result1, result2] = await Promise.all([
      getConfigBackup(env, backupId1),
      getConfigBackup(env, backupId2)
    ]);
    
    if (!result1.success || !result2.success) {
      return {
        success: false,
        error: 'One or both backups not found'
      };
    }
    
    const config1 = result1.backup.config;
    const config2 = result2.backup.config;
    
    // 简单的差异检测
    const diff = {
      smtps: {
        count1: config1?.smtps?.length || 0,
        count2: config2?.smtps?.length || 0,
        added: [],
        removed: []
      },
      settings: []
    };
    
    // 比较 SMTP 列表
    const smtps1 = (config1?.smtps || []).map(s => s.id || s.host);
    const smtps2 = (config2?.smtps || []).map(s => s.id || s.host);
    
    diff.smtps.added = smtps2.filter(s => !smtps1.includes(s));
    diff.smtps.removed = smtps1.filter(s => !smtps2.includes(s));
    
    // 比较关键设置
    const keysToCompare = [
      'resend.enabled', 'graph.enabled', 'alerts.enabled',
      'reputationProtection.enabled', 'unifiedSender.enabled'
    ];
    
    for (const key of keysToCompare) {
      const parts = key.split('.');
      const val1 = parts.length === 2 ? config1?.[parts[0]]?.[parts[1]] : config1?.[key];
      const val2 = parts.length === 2 ? config2?.[parts[0]]?.[parts[1]] : config2?.[key];
      
      if (val1 !== val2) {
        diff.settings.push({
          key,
          oldValue: val1,
          newValue: val2
        });
      }
    }
    
    return {
      success: true,
      backup1: {
        backupId: backupId1,
        version: result1.backup.version,
        createdAt: result1.backup.created_at
      },
      backup2: {
        backupId: backupId2,
        version: result2.backup.version,
        createdAt: result2.backup.created_at
      },
      diff
    };
  } catch (e) {
    console.error('Failed to compare config versions:', e);
    return {
      success: false,
      error: e.message
    };
  }
}

/**
 * 删除指定备份
 */
export async function deleteConfigBackup(env, backupId) {
  try {
    // 检查是否是当前版本
    const backup = await env.MAIL_DB.prepare(`
      SELECT is_current FROM config_backups WHERE backup_id = ?
    `).bind(backupId).first();
    
    if (!backup) {
      return {
        success: false,
        error: 'Backup not found'
      };
    }
    
    if (backup.is_current === 1) {
      return {
        success: false,
        error: 'Cannot delete current backup'
      };
    }
    
    await env.MAIL_DB.prepare(`
      DELETE FROM config_backups WHERE backup_id = ?
    `).bind(backupId).run();
    
    return {
      success: true,
      message: 'Backup deleted'
    };
  } catch (e) {
    console.error('Failed to delete config backup:', e);
    return {
      success: false,
      error: e.message
    };
  }
}