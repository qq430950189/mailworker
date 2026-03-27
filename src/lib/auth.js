import { httpError } from './errors.js';

/**
 * 管理接口认证
 * 
 * 支持两种认证方式（优先级从高到低）：
 * 1. Header Token: Authorization: Bearer <ADMIN_SECRET>
 * 2. URL 参数: ?secret=<ADMIN_SECRET>（已废弃，仅向后兼容）
 * 
 * 推荐使用 Header Token 方式，更安全：
 * - 不会出现在 URL 中（避免日志泄露）
 * - 不会出现在浏览器历史记录中
 * - 符合 OAuth 2.0 Bearer Token 规范
 */
export function authenticateAdmin(request, env) {
  const adminSecret = env.ADMIN_SECRET;
  
  if (!adminSecret) {
    throw httpError(500, 'config_error', 'ADMIN_SECRET 未配置');
  }

  // 方式1：Header Token（推荐）
  const authHeader = request.headers.get('Authorization');
  if (authHeader) {
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (match && match[1] === adminSecret) {
      return { method: 'header' };
    }
  }

  // 方式2：URL 参数（向后兼容，已废弃，生产环境禁用）
  const url = new URL(request.url);
  const urlSecret = url.searchParams.get('secret');
  if (urlSecret && env.ENV !== 'production') {
    if (urlSecret === adminSecret) {
      // 记录使用了已废弃的认证方式
      console.warn('Admin auth via URL secret is deprecated, use Authorization header instead');
      return { method: 'url', deprecated: true };
    }
  }

  throw httpError(403, 'forbidden', '未授权');
}

/**
 * 发送接口认证
 * 
 * 使用 Header Token 方式：
 * x-api-key: <SEND_API_KEY>
 */
export function authenticateSendApi(request, env) {
  const apiKey = request.headers.get('x-api-key');

  if (!apiKey) {
    throw httpError(401, 'missing_api_key', '缺少 x-api-key');
  }

  if (!env.SEND_API_KEY) {
    throw httpError(500, 'config_error', 'SEND_API_KEY 未配置');
  }

  // 支持多个 API Key（逗号分隔）
  const validKeys = env.SEND_API_KEY.split(',').map(k => k.trim()).filter(Boolean);
  
  if (!validKeys.includes(apiKey)) {
    throw httpError(403, 'invalid_api_key', 'API Key 不正确');
  }

  return { apiKeyHash: hashApiKey(apiKey) };
}

/**
 * 生成 API Key 的简单哈希（用于日志脱敏）
 */
function hashApiKey(apiKey) {
  if (!apiKey || apiKey.length < 8) return '***';
  return apiKey.substring(0, 4) + '***' + apiKey.substring(apiKey.length - 4);
}
