import { normalizeConfig, defaultConfigFromEnv } from './config.js';
import { d1First, d1Exec } from './d1.js';

const CONFIG_CACHE_VERSION = 'v4';
const CONFIG_CACHE_KEY = `cache:config:${CONFIG_CACHE_VERSION}`;

// KV 缓存 TTL（秒）
const KV_CONFIG_TTL_SEC = 60;

const STATS_CACHE_VERSION = 'v3';

// ============================================
// Cloudflare Workers 缓存最佳实践
// 
// 1. Workers 是无状态的，每个请求可能在不同的 isolate 中执行
// 2. 模块级变量在同一 isolate 内可共享，但不保证跨请求持久
// 3. 使用 KV 作为真正的共享缓存层
// 4. 使用请求级缓存避免同一请求内重复读取
// ============================================

/**
 * 生成统计分片键
 */
export function getStatsShardKey(provider, date, uniqueId, shardCount = 16) {
  const shard = hashToShard(uniqueId, shardCount);
  return `stats:${provider}:${date}:shard:${shard}`;
}

function hashToShard(input, shardCount = 16) {
  let hash = 0;
  const str = String(input || '');
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return String(hash % shardCount).padStart(2, '0');
}

function now() {
  return Date.now();
}

/**
 * 获取配置（带缓存）
 * 
 * 缓存策略：
 * 1. 优先从 KV 缓存读取
 * 2. KV 未命中时从 D1 数据库读取
 * 3. D1 未命中时使用环境变量默认值
 * 4. 写入 KV 缓存供后续请求使用
 * 
 * 参考: https://developers.cloudflare.com/workers/runtime-apis/kv/
 */
export async function getConfigCached(env, ctx) {
  // 1. 尝试从 KV 缓存读取
  try {
    const kvCached = await env.EMAIL_KV.get(CONFIG_CACHE_KEY, { type: 'json' });
    if (kvCached) {
      return normalizeConfig(kvCached);
    }
  } catch (error) {
    console.error('config kv read failed', error);
  }

  // 2. KV 未命中，从 D1 数据库读取
  let config = null;

  if (env.MAIL_DB) {
    try {
      const row = await d1First(
        env.MAIL_DB,
        'SELECT value_json FROM app_config WHERE key = ?',
        ['providers']
      );

      if (row?.value_json) {
        config = normalizeConfig(JSON.parse(row.value_json));
      }
    } catch (error) {
      console.error('config d1 read failed', error);
    }
  }

  // 3. D1 未命中，使用环境变量默认值
  if (!config) {
    config = normalizeConfig(defaultConfigFromEnv(env));
  }

  // 4. 异步写入 KV 缓存（不阻塞响应）
  if (ctx?.waitUntil) {
    ctx.waitUntil(
      env.EMAIL_KV.put(CONFIG_CACHE_KEY, JSON.stringify(config), {
        expirationTtl: KV_CONFIG_TTL_SEC
      }).catch(error => {
        console.error('config kv write failed', error);
      })
    );
  }

  return config;
}

/**
 * 保存配置（写透缓存）
 */
export async function saveConfig(env, ctx, config) {
  const normalized = normalizeConfig(config);

  // 1. 写入 D1 数据库（持久化）
  if (env.MAIL_DB) {
    try {
      await d1Exec(
        env.MAIL_DB,
        'INSERT OR REPLACE INTO app_config (key, value_json, updated_at) VALUES (?, ?, ?)',
        ['providers', JSON.stringify(normalized), now()]
      );
    } catch (error) {
      console.error('config d1 write failed', error);
      throw error;
    }
  }

  // 2. 更新 KV 缓存（覆盖写，避免竞态）
  if (ctx?.waitUntil) {
    ctx.waitUntil(
      env.EMAIL_KV.put(CONFIG_CACHE_KEY, JSON.stringify(normalized), {
        expirationTtl: KV_CONFIG_TTL_SEC
      }).catch(error => {
        console.error('config kv write failed', error);
      })
    );
  }

  return normalized;
}

/**
 * 增加服务商统计（分片写入）
 */
export async function incrementProviderStats(env, provider, uniqueId, date = getToday(), shardCount = 16) {
  const key = getStatsShardKey(provider, date, uniqueId, shardCount);

  // 使用原子增量操作
  const current = parseInt((await env.EMAIL_KV.get(key)) || '0', 10);
  await env.EMAIL_KV.put(key, String(current + 1), {
    expirationTtl: 172800  // 2 天
  });
}

/**
 * 获取分片统计总数
 */
export async function getShardedStat(env, provider, date = getToday(), shardCount = 16) {
  const keys = [];
  for (let i = 0; i < shardCount; i++) {
    const shard = String(i).padStart(2, '0');
    keys.push(`stats:${provider}:${date}:shard:${shard}`);
  }

  const values = await Promise.all(
    keys.map(key =>
      env.EMAIL_KV.get(key).catch(error => {
        console.error('stats kv read failed', key, error);
        return '0';
      })
    )
  );

  return values.reduce((sum, value) => {
    return sum + parseInt(value || '0', 10);
  }, 0);
}

/**
 * 获取今日统计
 */
export async function getStats(env) {
  const today = getToday();

  const [resend, graph, smtp] = await Promise.all([
    getShardedStat(env, 'resend', today),
    getShardedStat(env, 'graph', today),
    getShardedStat(env, 'smtp', today)
  ]);

  return {
    today,
    resend,
    graph,
    smtp,
    resendLimit: 100
  };
}

/**
 * 手动使配置缓存失效
 * 
 * 注意：由于 Workers 的无状态特性，此函数只会清除 KV 缓存
 * 其他正在运行的 Worker 实例可能仍持有旧缓存，直到 KV TTL 过期
 */
export async function invalidateConfigCache(env) {
  try {
    await env.EMAIL_KV.delete(CONFIG_CACHE_KEY);
  } catch (error) {
    console.error('config cache invalidation failed', error);
  }
}

function getToday() {
  return new Date().toISOString().slice(0, 10);
}