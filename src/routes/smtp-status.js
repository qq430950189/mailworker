import { authenticateAdmin } from '../lib/auth.js';
import { getConfigCached } from '../lib/cache.js';
import { getSmtpsStatus } from '../providers/smtp.js';
import { json } from '../lib/response.js';

/**
 * 获取所有 SMTP 服务器的状态
 * GET /admin/smtp/status?secret=...
 */
export async function handleSmtpStatus(request, env, ctx) {
  authenticateAdmin(request, env);
  
  const config = await getConfigCached(env, ctx);
  const status = await getSmtpsStatus(env, config);
  
  return json({
    success: true,
    data: status,
    timestamp: Date.now()
  });
}
