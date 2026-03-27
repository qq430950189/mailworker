import { authenticateAdmin } from '../lib/auth.js';
import { json } from '../lib/response.js';
import {
  listDlqRecordsWithFilter,
  getDlqRecordByRequestId
} from '../lib/delivery-store.js';
import { httpError } from '../lib/errors.js';
import { replayDlqRecord } from '../lib/replay.js';
import { logInfo } from '../lib/logger.js';

export async function handleDlqList(request, env) {
  authenticateAdmin(request, env);

  const url = new URL(request.url);
  const to = String(url.searchParams.get('to') || '').trim();
  const requestId = String(url.searchParams.get('requestId') || '').trim();
  const reason = String(url.searchParams.get('reason') || '').trim();
  const limit = Math.min(Number(url.searchParams.get('limit') || 20), 100);
  const page = Math.max(Number(url.searchParams.get('page') || 1), 1);
  const offset = (page - 1) * limit;

  const result = await listDlqRecordsWithFilter(env, {
    to,
    requestId,
    reason,
    limit,
    offset
  });

  return json({
    success: true,
    filters: { to, requestId, reason },
    page,
    limit,
    total: result.total,
    items: result.items
  });
}

export async function handleDlqReplay(request, env, ctx, requestId) {
  authenticateAdmin(request, env);

  let body;
  try {
    body = await request.json();
  } catch {
    throw httpError(400, 'invalid_json', 'DLQ 重放请求 JSON 格式错误');
  }

  const targetRequestId = String(body?.requestId || '').trim();
  if (!targetRequestId) {
    throw httpError(400, 'missing_request_id', '缺少 requestId');
  }

  const record = await getDlqRecordByRequestId(env, targetRequestId);
  if (!record) {
    throw httpError(404, 'dlq_record_not_found', '未找到对应的 DLQ 记录');
  }

  const result = await replayDlqRecord(env, record);

  ctx.waitUntil(
    logInfo(env, {
      type: 'dlq_replayed',
      requestId,
      targetRequestId,
      replayRequestId: result.requestId,
      ts: Date.now()
    })
  );

  return json({
    success: true,
    message: 'DLQ 记录已重新入队',
    replayed: result
  });
}
