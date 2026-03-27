import { safeReadText, getToday } from '../lib/utils.js';

const RESEND_DAILY_LIMIT = 100;

export function resendProvider() {
  return {
    name: 'resend',

    isEnabled(config) {
      return config?.resend?.enabled !== false;
    },

    validateConfig(config) {
      const c = config?.resend || {};
      if (!c.apiKey || !c.fromEmail) return 'Resend 配置不完整';
      return null;
    },

    async send(job, config, env) {
      const c = config.resend;
      const today = getToday();
      const key = `stats:resend:${today}`;
      const used = parseInt((await env.EMAIL_KV.get(key)) || '0', 10);

      if (used >= RESEND_DAILY_LIMIT) {
        const err = new Error('Resend 每日额度已达上限');
        err.code = 'resend_daily_limit_reached';
        err.retryable = false;
        throw err;
      }

      // 确定发件人（支持统一发件人）
      let fromEmail = c.fromEmail;
      let fromName = '';
      let replyTo = null;  // Reply-To 地址
      
      if (config?.unifiedSender?.enabled && config?.unifiedSender?.fromEmail) {
        fromEmail = config.unifiedSender.fromEmail;
        fromName = config.unifiedSender.fromName || '';
        
        // 设置 Reply-To（解决统一发件人的回信问题）
        // 优先使用配置的回复地址，否则使用 Resend 原始发件人地址
        if (config.unifiedSender.replyToEmail) {
          replyTo = config.unifiedSender.replyToName 
            ? `${config.unifiedSender.replyToName} <${config.unifiedSender.replyToEmail}>`
            : config.unifiedSender.replyToEmail;
        } else if (config.unifiedSender.replyToSmtpAccount !== false) {
          // 默认使用 Resend 配置的原始发件人作为回复地址
          replyTo = c.fromEmail;
        }
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);

      try {
        const requestBody = {
          from: fromName ? `${fromName} <${fromEmail}>` : fromEmail,
          to: job.to,
          subject: job.subject,
          html: job.body
        };
        
        // 添加 Reply-To（如果配置了）
        if (replyTo) {
          requestBody.reply_to = replyTo;
        }

        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${c.apiKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(requestBody),
          signal: controller.signal
        });

        const raw = await safeReadText(res);
        let data = null;
        try {
          data = raw ? JSON.parse(raw) : null;
        } catch {
          // JSON 解析失败时保持 data 为 null，后续会根据 res.ok 判断
        }

        if (!res.ok) {
          const err = new Error(`Resend 请求失败，状态码 ${res.status}`);
          err.code = `resend_http_${res.status}`;
          err.retryable = res.status === 429 || res.status >= 500;
          err.detail = raw;
          throw err;
        }

        return {
          provider: 'resend',
          id: data?.id || null
        };
      } catch (error) {
        if (error?.name === 'AbortError') {
          const err = new Error('Resend 请求超时');
          err.code = 'resend_timeout';
          err.retryable = true;
          throw err;
        }
        throw error;
      } finally {
        clearTimeout(timeoutId);
      }
    }
  };
}
