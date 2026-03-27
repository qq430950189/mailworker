const BREAKER_PREFIX = 'breaker';

export async function getBreakerState(env, providerName) {
  const key = `${BREAKER_PREFIX}:${providerName}`;
  return (await env.MAIL_META_KV.get(key, { type: 'json' })) || {
    failures: 0,
    open: false,
    openedAt: 0
  };
}

export async function canTryProvider(env, providerName) {
  const state = await getBreakerState(env, providerName);

  if (!state.open) return true;

  const cooldownMs = 60 * 1000;
  const now = Date.now();
  if (now - (state.openedAt || 0) > cooldownMs) {
    return true;
  }

  return false;
}

export async function recordProviderSuccess(env, providerName) {
  const key = `${BREAKER_PREFIX}:${providerName}`;
  await env.MAIL_META_KV.put(
    key,
    JSON.stringify({
      failures: 0,
      open: false,
      openedAt: 0,
      updatedAt: Date.now()
    }),
    { expirationTtl: 86400 }
  );
}

export async function recordProviderFailure(env, providerName) {
  const key = `${BREAKER_PREFIX}:${providerName}`;
  const current = await getBreakerState(env, providerName);
  const failures = (current.failures || 0) + 1;
  const open = failures >= 5;

  await env.MAIL_META_KV.put(
    key,
    JSON.stringify({
      failures,
      open,
      openedAt: open ? Date.now() : 0,
      updatedAt: Date.now()
    }),
    { expirationTtl: 86400 }
  );
}
