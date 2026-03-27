import { authenticateAdmin } from '../lib/auth.js';
import { json } from '../lib/response.js';
import { getStats } from '../lib/cache.js';

export async function handleStats(request, env) {
  authenticateAdmin(request, env);
  return json(await getStats(env));
}
