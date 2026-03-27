import { authenticateAdmin } from '../lib/auth.js';
import { json } from '../lib/response.js';
import {
  listLatestDeliveriesWithFilter,
  getDeliveryEventsByMessageId
} from '../lib/delivery-store.js';

export async function handleEvents(request, env) {
  authenticateAdmin(request, env);

  const url = new URL(request.url);
  const messageId = String(url.searchParams.get('messageId') || '').trim();

  if (messageId) {
    const items = await getDeliveryEventsByMessageId(env, messageId, 100);
    return json({
      success: true,
      mode: 'timeline',
      messageId,
      items
    });
  }

  const status = String(url.searchParams.get('status') || '').trim();
  const provider = String(url.searchParams.get('provider') || '').trim();
  const to = String(url.searchParams.get('to') || '').trim();
  const requestId = String(url.searchParams.get('requestId') || '').trim();
  const limit = Math.min(Number(url.searchParams.get('limit') || 20), 100);
  const page = Math.max(Number(url.searchParams.get('page') || 1), 1);
  const offset = (page - 1) * limit;

  const result = await listLatestDeliveriesWithFilter(env, {
    status,
    provider,
    to,
    requestId,
    limit,
    offset
  });

  return json({
    success: true,
    mode: 'latest',
    filters: { status, provider, to, requestId },
    page,
    limit,
    total: result.total,
    items: result.items
  });
}
