import { authenticateAdmin } from '../lib/auth.js';
import { json } from '../lib/response.js';
import { getDashboardStats, getAttemptStats } from '../lib/delivery-store.js';

export async function handleDashboard(request, env) {
  authenticateAdmin(request, env);

  const [dashboard, attempts] = await Promise.all([
    getDashboardStats(env),
    getAttemptStats(env)
  ]);

  return json({
    success: true,
    dashboard,
    attempts
  });
}
