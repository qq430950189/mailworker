/**
 * 配置备份路由
 * 
 * GET /admin/config/backups - 获取备份列表
 * GET /admin/config/backups/:backupId - 获取备份详情
 * POST /admin/config/backups - 创建备份
 * POST /admin/config/backups/:backupId/rollback - 回滚到指定版本
 * POST /admin/config/backups/compare - 对比两个版本
 * DELETE /admin/config/backups/:backupId - 删除备份
 */

import { authenticateAdmin } from '../lib/auth.js';
import { json } from '../lib/response.js';
import { 
  createConfigBackup,
  listConfigBackups,
  getConfigBackup,
  rollbackConfig,
  compareConfigVersions,
  deleteConfigBackup
} from '../lib/config-backup.js';
import { getConfigCached, invalidateConfigCache } from '../lib/cache.js';

/**
 * 获取备份列表
 * GET /admin/config/backups
 */
export async function handleListBackups(request, env, ctx) {
  authenticateAdmin(request, env);
  
  const url = new URL(request.url);
  const limit = parseInt(url.searchParams.get('limit') || '20', 10);
  const offset = parseInt(url.searchParams.get('offset') || '0', 10);
  
  const result = await listConfigBackups(env, { limit, offset });
  
  return json({
    success: result.success,
    data: {
      items: result.items,
      pagination: result.pagination
    },
    timestamp: Date.now()
  });
}

/**
 * 获取备份详情
 * GET /admin/config/backups/:backupId
 */
export async function handleGetBackup(request, env, ctx, requestId, params = {}) {
  authenticateAdmin(request, env);
  
  // 优先从路由参数获取，兼容旧方式
  const backupId = params.backupId || new URL(request.url).pathname.split('/').pop();
  
  const result = await getConfigBackup(env, backupId);
  
  if (!result.success) {
    return json({
      success: false,
      error: result.error
    }, 404);
  }
  
  return json({
    success: true,
    data: result.backup,
    timestamp: Date.now()
  });
}

/**
 * 创建备份
 * POST /admin/config/backups
 */
export async function handleCreateBackup(request, env, ctx) {
  authenticateAdmin(request, env);
  
  const config = await getConfigCached(env, ctx);
  const body = await request.json().catch(() => ({}));
  
  const result = await createConfigBackup(env, config, {
    source: body.source || 'manual',
    triggerBy: body.triggerBy || 'admin',
    changeDescription: body.changeDescription || ''
  });
  
  if (!result.success) {
    return json({
      success: false,
      error: result.error
    }, 500);
  }
  
  return json({
    success: true,
    message: '备份创建成功',
    data: {
      backupId: result.backupId,
      version: result.version,
      createdAt: result.createdAt,
      summary: result.summary
    }
  });
}

/**
 * 回滚到指定版本
 * POST /admin/config/backups/:backupId/rollback
 */
export async function handleRollbackConfig(request, env, ctx, requestId, params = {}) {
  authenticateAdmin(request, env);
  
  // 优先从路由参数获取，兼容旧方式
  let backupId = params.backupId;
  if (!backupId) {
    const url = new URL(request.url);
    const match = url.pathname.match(/\/admin\/config\/backups\/([^/]+)\/rollback$/);
    backupId = match?.[1];
  }
  
  const result = await rollbackConfig(env, backupId);
  
  if (!result.success) {
    return json({
      success: false,
      error: result.error
    }, 500);
  }
  
  // 回滚成功后，需要更新 KV 缓存
  if (result.config) {
    try {
      // 清除 KV 缓存
      await invalidateConfigCache(env);
    } catch (e) {
      // 忽略清除缓存失败
      console.error('Failed to clear config cache after rollback:', e);
    }
  }
  
  return json({
    success: true,
    message: result.message,
    data: {
      version: result.version,
      config: result.config
    }
  });
}

/**
 * 对比两个版本
 * POST /admin/config/backups/compare
 */
export async function handleCompareVersions(request, env, ctx) {
  authenticateAdmin(request, env);
  
  const body = await request.json();
  
  if (!body.backupId1 || !body.backupId2) {
    return json({
      success: false,
      error: 'Missing backupId1 or backupId2'
    }, 400);
  }
  
  const result = await compareConfigVersions(env, body.backupId1, body.backupId2);
  
  if (!result.success) {
    return json({
      success: false,
      error: result.error
    }, 500);
  }
  
  return json({
    success: true,
    data: result
  });
}

/**
 * 删除备份
 * DELETE /admin/config/backups/:backupId
 */
export async function handleDeleteBackup(request, env, ctx, requestId, params = {}) {
  authenticateAdmin(request, env);
  
  // 优先从路由参数获取，兼容旧方式
  const backupId = params.backupId || new URL(request.url).pathname.split('/').pop();
  
  const result = await deleteConfigBackup(env, backupId);
  
  if (!result.success) {
    return json({
      success: false,
      error: result.error
    }, result.error === 'Backup not found' ? 404 : 400);
  }
  
  return json({
    success: true,
    message: result.message
  });
}
