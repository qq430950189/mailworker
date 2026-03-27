部署前要做的 Secret 配置
这些值不要写进源码。我之所以强调这一点，是因为你这个项目涉及邮箱凭据和后台密钥，写死到仓库会很危险。
wrangler secret put ADMIN_SECRET
wrangler secret put SEND_API_KEY
wrangler secret put RESEND_API_KEY
wrangler secret put RESEND_FROM_EMAIL
wrangler secret put MS_TENANT_ID
wrangler secret put MS_CLIENT_ID
wrangler secret put MS_CLIENT_SECRET
wrangler secret put MS_FROM_EMAIL
wrangler secret put SMTP_HOST
wrangler secret put SMTP_USER
wrangler secret put SMTP_PASS
wrangler secret put RESEND_WEBHOOK_SECRET
wrangler secret put GRAPH_WEBHOOK_SECRET
wrangler secret put SMTP_WEBHOOK_SECRET
wrangler secret put DEFAULT_LOGPUSH_ENDPOINT
wrangler secret put DEFAULT_LOGPUSH_API_KEY


这版后台页面默认依赖你前面那套后端接口已经存在：

GET /stats?secret=...
GET /admin/config?secret=...
POST /admin/config?secret=...
POST /send

其中：

/stats 返回 today / resend / graph / smtp / resendLimit
/admin/config 返回 resend / graph / smtps
/send 支持 x-api-key

如果你现在后端返回字段和这里不完全一致，页面需要跟着微调。
建议你顺手补的后端小改动
为了让这份后台页面更完整，我建议你把 /stats 返回固定成下面这种：
json复制{  "today": "2026-03-18",  "resend": 12,  "graph": 3,  "smtp": 1,  "resendLimit": 100}

这样改的原因是前端现在会展示 resendLimit，如果没有这个字段，虽然不会崩，但卡片信息会不完整。

