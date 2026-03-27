import { getGraphTokenEnhanced } from '../lib/graph-token.js';
import { safeReadText } from '../lib/utils.js';

export function graphProvider() {
  return {
    name: 'graph',

    isEnabled(config) {
      return config?.graph?.enabled !== false;
    },

    validateConfig(config) {
      const c = config?.graph || {};
      if (!c.tenantId || !c.clientId || !c.clientSecret || !c.fromEmail) {
        return 'Graph 配置不完整';
      }
      return null;
    },

    async send(job, config, env, ctx) {
      const c = config.graph;
      const accessToken = await getGraphTokenEnhanced(c, env, ctx);

      // 确定发件人（支持统一发件人）
      let fromEmail = c.fromEmail;
      let replyTo = null;  // Reply-To 地址
      
      if (config?.unifiedSender?.enabled && config?.unifiedSender?.fromEmail) {
        fromEmail = config.unifiedSender.fromEmail;
        
        // 设置 Reply-To（解决统一发件人的回信问题）
        // 优先使用配置的回复地址，否则使用 Graph 原始发件人地址
        if (config.unifiedSender.replyToEmail) {
          replyTo = {
            emailAddress: {
              address: config.unifiedSender.replyToEmail,
              name: config.unifiedSender.replyToName || ''
            }
          };
        } else if (config.unifiedSender.replyToSmtpAccount !== false) {
          // 默认使用 Graph 配置的原始发件人作为回复地址
          replyTo = {
            emailAddress: {
              address: c.fromEmail
            }
          };
        }
      }

      const messageBody = {
        subject: job.subject,
        body: {
          contentType: 'HTML',
          content: job.body
        },
        from: {
          emailAddress: {
            address: fromEmail  // 使用统一的发件人域名
          }
        },
        toRecipients: [
          {
            emailAddress: { address: job.to }
          }
        ]
      };

      // 添加 Reply-To（如果配置了）
      if (replyTo) {
        messageBody.replyTo = [replyTo];
      }

      const res = await fetch(
        `https://graph.microsoft.com/v1.0/users/${c.fromEmail}/sendMail`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            message: messageBody,
            saveToSentItems: false
          })
        }
      );

      const raw = await safeReadText(res);

      if (!res.ok) {
        const err = new Error(`Graph 请求失败，状态码 ${res.status}`);
        err.code = `graph_http_${res.status}`;
        err.retryable = res.status === 429 || res.status >= 500;
        err.detail = raw;
        throw err;
      }

      return {
        provider: 'graph',
        id: null
      };
    }
  };
}
