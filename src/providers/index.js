import { resendProvider } from './resend.js';
import { graphProvider } from './graph.js';
import { smtpProvider } from './smtp.js';
import { logInfo, logError } from '../lib/logger.js';
import { incrementProviderStats, getConfigCached } from '../lib/cache.js';
import { evaluateAlerts } from '../lib/alerts.js';
import { httpError } from '../lib/errors.js';
import { sortProvidersByPriority } from '../lib/provider-priority.js';
import {
  canTryProvider,
  getBreakerState,
  recordProviderFailure,
  recordProviderSuccess
} from '../lib/circuit-breaker.js';
import {
  shouldRetryProvider,
  shouldMoveToNextProvider,
  shouldSendToDlq
} from '../lib/retry-policy.js';
import {
  markFailed,
  markSent
} from '../lib/idempotency.js';
import {
  saveDeliveryEvent,
  saveDlqRecord
} from '../lib/delivery-store.js';

export async function processMailJob(job, env, ctx) {
  const config = await getConfigCached(env, ctx);
  const baseProviders = [resendProvider(), graphProvider(), smtpProvider()];

  const breakerStates = {};
  for (const p of baseProviders) {
    breakerStates[p.name] = await getBreakerState(env, p.name);
  }

  const providers = sortProvidersByPriority(baseProviders, config, breakerStates);

  let lastError = null;
  job.attempt = (job.attempt || 0) + 1;
  job.providerAttempts = job.providerAttempts || {};

  for (const provider of providers) {
    if (!provider.isEnabled(config)) continue;

    const canTry = await canTryProvider(env, provider.name);
    if (!canTry) {
      await logInfo(env, {
        type: 'provider_skipped_by_breaker',
        requestId: job.requestId,
        provider: provider.name,
        ts: Date.now()
      });
      continue;
    }

    const configError = provider.validateConfig(config);
    if (configError) {
      await logError(env, {
        type: 'provider_config_invalid',
        requestId: job.requestId,
        provider: provider.name,
        message: configError,
        ts: Date.now()
      });
      continue;
    }

    job.providerAttempts[provider.name] = job.providerAttempts[provider.name] || 0;

    let providerDone = false;
    while (!providerDone) {
      try {
        job.providerAttempts[provider.name] += 1;

        await logInfo(env, {
          type: 'provider_attempt',
          requestId: job.requestId,
          provider: provider.name,
          attempt: job.providerAttempts[provider.name],
          to: job.to,
          ts: Date.now()
        });

        const result = await provider.send(job, config, env, ctx);

        // 校验返回值：必须是非 null 对象且包含 provider 字段
        if (!result || typeof result !== 'object' || !result.provider) {
          throw httpError(500, 'invalid_provider_result', 
            `Provider ${provider.name} 返回了无效的结果`, 
            JSON.stringify({ result }));
        }

        // SMTP 已在内部处理熔断和统计，不需要再记录
        if (provider.name !== 'smtp') {
          await recordProviderSuccess(env, provider.name);
          await incrementProviderStats(env, provider.name, job.requestId);
        }
        await markSent(env, job.idempotencyKey, {
          requestId: job.requestId,
          provider: provider.name,
          smtpId: result?.smtpId || null
        });

        // 异步保存投递事件，失败时记录错误但不影响主流程
        ctx.waitUntil(
          saveDeliveryEvent(env, {
            requestId: job.requestId,
            idempotencyKey: job.idempotencyKey,
            messageId: result?.id || job.requestId,
            provider: provider.name,
            status: 'sent',
            to: job.to,
            subject: job.subject,
            raw: result || null
          }, config).catch(err => {
            console.error('saveDeliveryEvent failed:', err?.message || err);
          })
        );

        await logInfo(env, {
          type: 'provider_success',
          requestId: job.requestId,
          provider: provider.name,
          result,
          ts: Date.now()
        });
        
        ctx.waitUntil(
          evaluateAlerts(env, ctx, config).catch(err => {
            console.error('evaluateAlerts failed', err);
          })
        );
        return result;
      } catch (error) {
        lastError = error;

        // SMTP 已在内部处理熔断，不需要再记录
        if (provider.name !== 'smtp') {
          await recordProviderFailure(env, provider.name);
        }

        await logError(env, {
          type: 'provider_failed',
          requestId: job.requestId,
          provider: provider.name,
          code: error?.code || 'provider_failed',
          message: error?.message || 'provider failed',
          detail: error?.detail || '',
          retryable: !!error?.retryable,
          ts: Date.now()
        });

        if (shouldRetryProvider(error, job.providerAttempts[provider.name])) {
          continue;
        }

        providerDone = true;

        if (!shouldMoveToNextProvider(error, job.providerAttempts[provider.name])) {
          break;
        }
      }
    }
  }

  await markFailed(env, job.idempotencyKey, {
    requestId: job.requestId,
    reason: lastError?.message || 'all providers failed'
  });

  // 异步保存投递事件，失败时记录错误
  ctx.waitUntil(
    saveDeliveryEvent(env, {
      requestId: job.requestId,
      idempotencyKey: job.idempotencyKey,
      messageId: job.requestId,
      provider: 'none',
      status: 'failed',
      to: job.to,
      subject: job.subject,
      reason: lastError?.message || '',
      raw: {
        code: lastError?.code || '',
        detail: lastError?.detail || ''
      }
    }, config).catch(err => {
      console.error('saveDeliveryEvent failed:', err?.message || err);
    })
  );

  if (shouldSendToDlq(job)) {
    // 异步保存到死信队列，失败时记录错误
    ctx.waitUntil(
      saveDlqRecord(env, {
        requestId: job.requestId,
        idempotencyKey: job.idempotencyKey,
        to: job.to,
        subject: job.subject,
        reason: lastError?.message || 'unknown',
        providerAttempts: job.providerAttempts
      }, config).catch(err => {
        console.error('saveDlqRecord failed:', err?.message || err);
      })
    );
  }
  ctx.waitUntil(
    evaluateAlerts(env, ctx, config).catch(err => {
      console.error('evaluateAlerts failed', err);
    })
  );
  throw lastError || httpError(500, 'all_providers_failed', '所有发信通道均失败');
}
