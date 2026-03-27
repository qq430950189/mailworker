import { authenticateAdmin } from '../lib/auth.js';
import { httpError } from '../lib/errors.js';
import { getTextFromR2 } from '../lib/r2.js';

export async function handleRawObject(request, env) {
  authenticateAdmin(request, env);

  if (!env.MAIL_RAW_BUCKET) {
    throw httpError(500, 'r2_not_bound', 'MAIL_RAW_BUCKET 未绑定');
  }

  const url = new URL(request.url);
  const key = String(url.searchParams.get('key') || '').trim();

  if (!key) {
    throw httpError(400, 'missing_r2_key', '缺少 R2 key');
  }

  const content = await getTextFromR2(env.MAIL_RAW_BUCKET, key);
  if (content == null) {
    throw httpError(404, 'raw_object_not_found', '未找到对应原始内容');
  }

  return new Response(content, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8'
    }
  });
}
