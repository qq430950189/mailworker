import { safeReadText } from './utils.js';

const KV_GRAPH_TOKEN_KEY = 'cache:graph:token:v2';

/**
 * 获取 Microsoft Graph API Token
 * 
 * 注意：Cloudflare Workers 的 isolate 可能随时被回收，
 * 因此不使用模块级变量缓存，完全依赖 KV 缓存。
 * 
 * 缓存策略：
 * - Token 有效期通常为 1 小时
 * - 提前 5 分钟刷新，避免边界情况
 * - KV 缓存 TTL 设为 1 小时
 */
export async function getGraphTokenEnhanced(graphConfig, env, ctx) {
  // 1. 从 KV 读取缓存的 token
  const cached = await env.EMAIL_KV.get(KV_GRAPH_TOKEN_KEY, { type: 'json' });
  
  if (cached?.accessToken && Date.now() < cached.expiresAt) {
    // Token 仍然有效，直接返回
    return cached.accessToken;
  }

  // 2. Token 不存在或已过期，请求新 token
  const tokenRes = await fetch(
    `https://login.microsoftonline.com/${graphConfig.tenantId}/oauth2/v2.0/token`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: new URLSearchParams({
        client_id: graphConfig.clientId,
        client_secret: graphConfig.clientSecret,
        scope: 'https://graph.microsoft.com/.default',
        grant_type: 'client_credentials'
      })
    }
  );

  const raw = await safeReadText(tokenRes);
  let data = null;

  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    // JSON 解析失败，保持 data 为 null
  }

  if (!tokenRes.ok || !data?.access_token) {
    const err = new Error('Graph Token 获取失败');
    err.code = 'graph_token_fetch_failed';
    err.retryable = true;
    err.detail = raw;
    throw err;
  }

  // 3. 计算过期时间（提前 5 分钟刷新）
  const expiresAt = Date.now() + Math.max((data.expires_in || 3600) - 300, 60) * 1000;

  const tokenPayload = {
    accessToken: data.access_token,
    expiresAt
  };

  // 4. 异步写入 KV 缓存
  ctx.waitUntil(
    env.EMAIL_KV.put(KV_GRAPH_TOKEN_KEY, JSON.stringify(tokenPayload), {
      expirationTtl: 3600
    })
  );

  return tokenPayload.accessToken;
}
