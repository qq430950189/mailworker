import { authenticateAdmin } from '../lib/auth.js';
import { json } from '../lib/response.js';
import { listRecentIncidents } from '../lib/alert-lifecycle.js';

export async function handleIncidents(request, env) {
  authenticateAdmin(request, env);

  const items = await listRecentIncidents(env, 100);
  return json({
    success: true,
    items
  });
}
