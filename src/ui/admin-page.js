export function serveAdminPage() {
  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>邮箱发信管理后台</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <style>
    body { font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    .input {
      width: 100%;
      background: #1f2937;
      border: 1px solid #374151;
      border-radius: 0.9rem;
      padding: 0.85rem 1rem;
      color: #f9fafb;
      outline: none;
    }
    .input:focus {
      border-color: #10b981;
      box-shadow: 0 0 0 3px rgba(16,185,129,.15);
    }
    .textarea {
      width: 100%;
      min-height: 180px;
      background: #1f2937;
      border: 1px solid #374151;
      border-radius: 0.9rem;
      padding: 1rem;
      color: #f9fafb;
      outline: none;
      resize: vertical;
    }
    .textarea:focus {
      border-color: #10b981;
      box-shadow: 0 0 0 3px rgba(16,185,129,.15);
    }
    .btn {
      border-radius: 1rem;
      transition: all .2s ease;
    }
    .btn:disabled {
      opacity: .6;
      cursor: not-allowed;
    }
    .card {
      background: rgba(17,24,39,.92);
      border: 1px solid rgba(55,65,81,.9);
      border-radius: 1.25rem;
    }
    .muted {
      color: #9ca3af;
    }
    .tag {
      display: inline-flex;
      align-items: center;
      gap: .25rem;
      font-size: .75rem;
      padding: .25rem .55rem;
      border-radius: 999px;
      background: #111827;
      border: 1px solid #374151;
      color: #d1d5db;
    }
    .danger {
      color: #fca5a5;
    }
    .success {
      color: #86efac;
    }
    .warn {
      color: #fcd34d;
    }
    .sticky-bar {
      position: sticky;
      top: 0;
      z-index: 20;
      backdrop-filter: blur(10px);
      background: rgba(3,7,18,.75);
      border-bottom: 1px solid rgba(55,65,81,.7);
    }
  </style>
</head>
<body class="bg-gray-950 text-gray-100">
  <div class="sticky-bar">
    <div class="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-4">
      <div>
        <h1 class="text-2xl md:text-3xl font-bold text-emerald-400">邮箱发信管理后台</h1>
        <p class="text-sm muted mt-1">配置 Provider、查看统计、测试发信、管理 SMTP 兜底链路</p>
      </div>
      <div class="flex items-center gap-3">
        <span class="tag">Admin Console</span>
        <button id="reload-btn" class="btn px-4 py-2 bg-gray-800 hover:bg-gray-700">刷新数据</button>
      </div>
    </div>
  </div>

  <div class="max-w-7xl mx-auto px-6 py-8">
    <div id="page-message" class="hidden mb-6 rounded-2xl px-5 py-4 text-sm"></div>

    <div class="grid grid-cols-1 md:grid-cols-4 gap-5 mb-8" id="stats-cards">
      <div class="card p-5 animate-pulse">
        <div class="h-4 w-24 bg-gray-800 rounded mb-3"></div>
        <div class="h-8 w-16 bg-gray-800 rounded"></div>
      </div>
      <div class="card p-5 animate-pulse">
        <div class="h-4 w-24 bg-gray-800 rounded mb-3"></div>
        <div class="h-8 w-16 bg-gray-800 rounded"></div>
      </div>
      <div class="card p-5 animate-pulse">
        <div class="h-4 w-24 bg-gray-800 rounded mb-3"></div>
        <div class="h-8 w-16 bg-gray-800 rounded"></div>
      </div>
      <div class="card p-5 animate-pulse">
        <div class="h-4 w-24 bg-gray-800 rounded mb-3"></div>
        <div class="h-8 w-16 bg-gray-800 rounded"></div>
      </div>
    </div>
    <div class="grid grid-cols-1 xl:grid-cols-2 gap-8 mb-8">
      <section class="card p-6">
        <div class="flex items-center justify-between gap-3 mb-4">
          <div>
            <h2 class="text-xl font-semibold">最近 24 小时发送趋势</h2>
            <p class="text-sm muted mt-1">按小时聚合发送事件</p>
          </div>
          <button id="reload-dashboard-btn" class="btn px-4 py-2 bg-gray-800 hover:bg-gray-700">刷新看板</button>
        </div>
        <div id="send-trend-chart"></div>
      </section>

      <section class="card p-6">
        <div class="mb-4">
          <h2 class="text-xl font-semibold">最近 24 小时 DLQ 趋势</h2>
          <p class="text-sm muted mt-1">按小时聚合死信数量</p>
        </div>
        <div id="dlq-trend-chart"></div>
      </section>
    </div>

    <div class="grid grid-cols-1 xl:grid-cols-3 gap-8 mb-8">
      <section class="card p-6">
        <h2 class="text-xl font-semibold mb-4">状态分布</h2>
        <div id="status-distribution" class="space-y-3"></div>
      </section>

      <section class="card p-6">
        <h2 class="text-xl font-semibold mb-4">Provider 成功量</h2>
        <div id="provider-distribution" class="space-y-3"></div>
      </section>

      <section class="card p-6">
        <h2 class="text-xl font-semibold mb-4">尝试统计</h2>
        <div id="attempt-stats" class="space-y-3"></div>
      </section>
      <section class="card p-6 mb-8">
        <div class="flex items-center justify-between gap-3 mb-4">
          <div>
            <h2 class="text-xl font-semibold">最近告警记录</h2>
            <p class="text-sm muted mt-1">显示最近触发的异常提醒</p>
          </div>
          <button id="reload-alerts-btn" class="btn px-4 py-2 bg-gray-800 hover:bg-gray-700">刷新告警</button>
        </div>

        <div id="alerts-empty" class="hidden rounded-2xl border border-dashed border-gray-700 px-4 py-5 text-sm muted">
          当前没有告警记录
        </div>

        <div id="alerts-list" class="space-y-4"></div>
      </section>
      <section class="card p-6 mb-8">
        <div class="flex items-center justify-between gap-3 mb-4">
          <div>
            <h2 class="text-xl font-semibold">告警生命周期</h2>
            <p class="text-sm muted mt-1">查看当前 open / resolved 的告警实例</p>
          </div>
          <button id="reload-incidents-btn" class="btn px-4 py-2 bg-gray-800 hover:bg-gray-700">刷新生命周期</button>
        </div>

        <div id="incidents-empty" class="hidden rounded-2xl border border-dashed border-gray-700 px-4 py-5 text-sm muted">
          当前没有告警实例
        </div>

        <div id="incidents-list" class="space-y-4"></div>
      </section>
    </div>

    <div class="grid grid-cols-1 xl:grid-cols-3 gap-8">
      <div class="xl:col-span-2 space-y-8">
        <section class="card p-6">
          <div class="flex items-center justify-between gap-3 mb-6">
            <div>
              <h2 class="text-xl font-semibold">发信通道配置</h2>
              <p class="text-sm muted mt-1">修改后会实时写入配置存储，并刷新缓存</p>
            </div>
            <span id="config-status" class="tag">未加载</span>
          </div>

          <div class="space-y-8">
            <div>
              <div class="flex items-center justify-between mb-4">
                <h3 class="text-lg font-medium">Resend 主通道</h3>
                <label class="flex items-center gap-2 text-sm muted">
                  <input id="resend-enabled" type="checkbox" class="accent-emerald-500" />
                  启用
                </label>
              </div>
              <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label class="block text-sm muted mb-2">API Key</label>
                  <input id="resend-key" type="password" class="input" placeholder="re_xxxxx" />
                </div>
                <div>
                  <label class="block text-sm muted mb-2">发件邮箱</label>
                  <input id="resend-from" type="text" class="input" placeholder="noreply@example.com" />
                </div>
              </div>
            </div>

            <div class="border-t border-gray-800 pt-8">
              <div class="flex items-center justify-between mb-4">
                <h3 class="text-lg font-medium">Microsoft Graph</h3>
                <label class="flex items-center gap-2 text-sm muted">
                  <input id="graph-enabled" type="checkbox" class="accent-emerald-500" />
                  启用
                </label>
              </div>
              <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label class="block text-sm muted mb-2">Tenant ID</label>
                  <input id="graph-tenant" type="text" class="input" placeholder="tenant-id" />
                </div>
                <div>
                  <label class="block text-sm muted mb-2">Client ID</label>
                  <input id="graph-client" type="text" class="input" placeholder="client-id" />
                </div>
                <div>
                  <label class="block text-sm muted mb-2">Client Secret</label>
                  <input id="graph-secret" type="password" class="input" placeholder="client-secret" />
                </div>
                <div>
                  <label class="block text-sm muted mb-2">发件邮箱</label>
                  <input id="graph-from" type="text" class="input" placeholder="outlook@example.com" />
                </div>
              </div>
            </div>

            <div class="border-t border-gray-800 pt-8">
              <div class="flex items-center justify-between gap-4 mb-4">
                <div>
                  <h3 class="text-lg font-medium">SMTP 兜底配置</h3>
                  <p class="text-sm muted mt-1">可添加多个，队列消费时按顺序尝试</p>
                </div>
                <button id="add-smtp-btn" class="btn px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white">+ 添加 SMTP</button>
              </div>

              <div id="smtp-list" class="space-y-4"></div>

              <div id="smtp-empty" class="hidden rounded-2xl border border-dashed border-gray-700 px-5 py-6 text-sm muted">
                当前没有 SMTP 配置
              </div>

              <div id="smtp-form-wrap" class="hidden mt-6 rounded-2xl border border-gray-800 bg-gray-950 p-5">
                <div class="flex items-center justify-between mb-4">
                  <h4 class="font-medium">新增 SMTP 配置</h4>
                  <button id="cancel-smtp-btn" class="btn px-3 py-2 bg-gray-800 hover:bg-gray-700 text-sm">取消</button>
                </div>
                <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label class="block text-sm muted mb-2">名称</label>
                    <input id="new-smtp-name" class="input" placeholder="例如 Gmail / Mailgun SMTP" />
                  </div>
                  <div>
                    <label class="block text-sm muted mb-2">Host</label>
                    <input id="new-smtp-host" class="input" placeholder="smtp.gmail.com" />
                  </div>
                  <div>
                    <label class="block text-sm muted mb-2">Port</label>
                    <input id="new-smtp-port" type="number" class="input" placeholder="465" value="465" />
                  </div>
                  <div>
                    <label class="block text-sm muted mb-2">用户名 / 邮箱</label>
                    <input id="new-smtp-user" class="input" placeholder="sender@example.com" />
                  </div>
                  <div>
                    <label class="block text-sm muted mb-2">密码 / 应用专用密码</label>
                    <input id="new-smtp-pass" type="password" class="input" placeholder="password" />
                  </div>
                  <div class="flex flex-wrap items-center gap-6 pt-8">
                    <label class="flex items-center gap-2 text-sm muted">
                      <input id="new-smtp-secure" type="checkbox" class="accent-emerald-500" checked />
                      secure
                    </label>
                    <label class="flex items-center gap-2 text-sm muted">
                      <input id="new-smtp-starttls" type="checkbox" class="accent-emerald-500" />
                      startTls
                    </label>
                  </div>
                </div>
                <button id="save-smtp-btn" class="btn mt-5 w-full bg-emerald-500 hover:bg-emerald-600 py-3 font-medium text-white">
                  保存到当前配置
                </button>
              </div>
            </div>
            <div class="border-t border-gray-800 pt-8">
              <div class="flex items-center justify-between mb-4">
                <h3 class="text-lg font-medium">日志外推 / Logpush</h3>
                <label class="flex items-center gap-2 text-sm muted">
                  <input id="logpush-enabled" type="checkbox" class="accent-emerald-500" />
                  启用
                </label>
              </div>

              <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label class="block text-sm muted mb-2">推送端点</label>
                  <input id="logpush-endpoint" type="text" class="input" placeholder="https://your-log-endpoint.example.com/ingest" />
                </div>
                <div>
                  <label class="block text-sm muted mb-2">API Key</label>
                  <input id="logpush-api-key" type="password" class="input" placeholder="Bearer token" />
                </div>
                <div>
                  <label class="block text-sm muted mb-2">采样率</label>
                  <input id="logpush-sample-rate" type="number" min="1" class="input" placeholder="1" value="1" />
                </div>
              </div>
            </div>
            <div class="border-t border-gray-800 pt-8">
              <h3 class="text-lg font-medium mb-4">存储策略</h3>
              <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label class="flex items-center gap-2 text-sm muted">
                  <input id="storage-save-raw" type="checkbox" class="accent-emerald-500" />
                  保存原始 Payload 到 R2
                </label>
                <label class="flex items-center gap-2 text-sm muted">
                  <input id="storage-save-body" type="checkbox" class="accent-emerald-500" />
                  保存邮件 HTML 到 R2
                </label>
                <div>
                  <label class="block text-sm muted mb-2">原始数据保留天数</label>
                  <input id="storage-retention-days" type="number" min="1" class="input" value="30" />
                </div>
              </div>
            </div>
            <div class="border-t border-gray-800 pt-8">
              <div class="flex items-center justify-between mb-4">
                <h3 class="text-lg font-medium">异常告警</h3>
                <label class="flex items-center gap-2 text-sm muted">
                  <input id="alerts-enabled" type="checkbox" class="accent-emerald-500" />
                  启用
                </label>
              </div>

              <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label class="block text-sm muted mb-2">退信阈值（10 分钟）</label>
                  <input id="alert-bounced10m" type="number" class="input" value="20" />
                </div>
                <div>
                  <label class="block text-sm muted mb-2">DLQ 阈值（10 分钟）</label>
                  <input id="alert-dlq10m" type="number" class="input" value="10" />
                </div>
                <div>
                  <label class="block text-sm muted mb-2">投诉阈值（10 分钟）</label>
                  <input id="alert-complained10m" type="number" class="input" value="1" />
                </div>
                <div>
                  <label class="block text-sm muted mb-2">Provider 成功率阈值（10 分钟，%）</label>
                  <input id="alert-provider-success-rate" type="number" class="input" value="80" />
                </div>
                <div>
                  <label class="block text-sm muted mb-2">平均尝试阈值（10 分钟）</label>
                  <input id="alert-avg-attempts" type="number" class="input" value="2" />
                </div>
                <div>
                  <label class="block text-sm muted mb-2">告警冷却时间（分钟）</label>
                  <input id="alert-cooldown-minutes" type="number" class="input" value="10" />
                </div>
              </div>

              <div class="mt-6 grid grid-cols-1 md:grid-cols-2 gap-6">
                <div class="rounded-2xl border border-gray-800 p-4">
                  <div class="flex items-center justify-between mb-3">
                    <h4 class="font-medium">Webhook 通知</h4>
                    <label class="flex items-center gap-2 text-sm muted">
                      <input id="alert-webhook-enabled" type="checkbox" class="accent-emerald-500" />
                      启用
                    </label>
                  </div>
                  <div class="space-y-3">
                    <input id="alert-webhook-url" type="text" class="input" placeholder="https://example.com/webhook" />
                    <input id="alert-webhook-secret" type="password" class="input" placeholder="可选 Bearer Token" />
                  </div>
                </div>

                <div class="rounded-2xl border border-gray-800 p-4">
                  <div class="flex items-center justify-between mb-3">
                    <h4 class="font-medium">邮件通知</h4>
                    <label class="flex items-center gap-2 text-sm muted">
                      <input id="alert-email-enabled" type="checkbox" class="accent-emerald-500" />
                      启用
                    </label>
                  </div>
                  <div class="space-y-3">
                    <input id="alert-email-to" type="email" class="input" placeholder="ops@example.com" />
                  </div>
                </div>
                <div class="rounded-2xl border border-gray-800 p-4 mt-6">
                  <div class="flex items-center justify-between mb-3">
                    <h4 class="font-medium">Ops Webhook 模板</h4>
                    <label class="flex items-center gap-2 text-sm muted">
                      <input id="alert-ops-enabled" type="checkbox" class="accent-emerald-500" />
                      启用
                    </label>
                  </div>
                  <div class="space-y-3">
                    <input id="alert-ops-url" type="text" class="input" placeholder="https://ops.example.com/webhook" />
                    <input id="alert-ops-secret" type="password" class="input" placeholder="可选 Bearer Token" />
                    <textarea id="alert-ops-template" class="textarea font-mono" placeholder='{"title":"{{title}}","message":"{{message}}","state":"{{state}}","severity":"{{severity}}","payload":{{payload}}}'></textarea>
                  </div>
                </div>
                <div class="rounded-2xl border border-gray-800 p-4 mt-6">
                  <div class="flex items-center justify-between mb-3">
                    <h4 class="font-medium">RESTful API 模板</h4>
                    <label class="flex items-center gap-2 text-sm muted">
                      <input id="alert-rest-enabled" type="checkbox" class="accent-emerald-500" />
                      启用
                    </label>
                  </div>
                  <div class="space-y-3">
                    <input id="alert-rest-url" type="text" class="input" placeholder="https://api.example.com/alerts" />
                    <input id="alert-rest-method" type="text" class="input" placeholder="POST" value="POST" />
                    <textarea id="alert-rest-headers" class="textarea font-mono" placeholder='{"Authorization":"Bearer xxx","X-App":"mail-worker"}'></textarea>
                    <textarea id="alert-rest-template" class="textarea font-mono" placeholder='{"event":"mail_alert","state":"{{state}}","title":"{{title}}","message":"{{message}}","payload":{{payload}}}'></textarea>
                  </div>
                </div>
                <div class="mt-6 rounded-2xl border border-gray-800 p-4 bg-gray-950">
                  <div class="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                    <div>
                      <h4 class="font-medium">测试告警</h4>
                      <p class="text-sm muted mt-1">手动触发一条测试告警，验证 webhook / Ops Webhook / RESTful API / 邮件模板是否正常</p>
                    </div>
                    <div class="flex flex-wrap gap-3">
                      <select id="test-alert-severity" class="input" style="min-width: 140px;">
                        <option value="info">info</option>
                        <option value="warning">warning</option>
                        <option value="critical">critical</option>
                      </select>
                      <button id="send-test-alert-btn" class="btn px-5 py-3 bg-amber-500 hover:bg-amber-600 text-white font-medium">
                        发送测试告警
                      </button>
                    </div>
                  </div>

                  <div class="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
                    <input id="test-alert-title" class="input" placeholder="测试告警标题（可选）" value="测试告警" />
                    <input id="test-alert-message" class="input" placeholder="测试告警内容（可选）" value="这是一条手动触发的测试告警，用于验证通知通道是否正常。" />
                  </div>

                  <div class="mt-4">
                    <label class="block text-sm muted mb-2">测试 Payload（JSON，可选）</label>
                    <textarea id="test-alert-payload" class="textarea font-mono" placeholder='{"env":"production","operator":"admin"}'></textarea>
                  </div>

                  <div class="mt-4">
                    <div class="text-sm muted mb-2">测试结果</div>
                    <pre id="test-alert-result" class="rounded-2xl bg-gray-900 border border-gray-800 p-4 text-xs whitespace-pre-wrap">等待触发...</pre>
                  </div>
                </div>
              </div>
            </div>
            <div class="border-t border-gray-800 pt-8 mt-8">
              <h3 class="text-lg font-medium mb-4">系统告警通知策略</h3>
              <p class="text-sm muted mb-6">可按严重程度配置实时发送、定时汇总或关闭通知</p>

              <div class="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div class="rounded-2xl border border-gray-800 p-4 bg-gray-950">
                  <h4 class="font-medium mb-3">Critical</h4>
                  <div class="space-y-3">
                    <select id="policy-critical-mode" class="input">
                      <option value="realtime">实时发送</option>
                      <option value="digest">汇总发送</option>
                      <option value="disabled">关闭</option>
                    </select>
                    <input id="policy-critical-interval" type="number" class="input" placeholder="间隔分钟" value="0" />
                    <label class="flex items-center gap-2 text-sm muted">
                      <input id="policy-critical-aggregate" type="checkbox" class="accent-emerald-500" />
                      汇总同类消息
                    </label>
                  </div>
                </div>

                <div class="rounded-2xl border border-gray-800 p-4 bg-gray-950">
                  <h4 class="font-medium mb-3">Warning</h4>
                  <div class="space-y-3">
                    <select id="policy-warning-mode" class="input">
                      <option value="realtime">实时发送</option>
                      <option value="digest">汇总发送</option>
                      <option value="disabled">关闭</option>
                    </select>
                    <input id="policy-warning-interval" type="number" class="input" placeholder="间隔分钟" value="5" />
                    <label class="flex items-center gap-2 text-sm muted">
                      <input id="policy-warning-aggregate" type="checkbox" class="accent-emerald-500" checked />
                      汇总同类消息
                    </label>
                  </div>
                </div>

                <div class="rounded-2xl border border-gray-800 p-4 bg-gray-950">
                  <h4 class="font-medium mb-3">Info</h4>
                  <div class="space-y-3">
                    <select id="policy-info-mode" class="input">
                      <option value="realtime">实时发送</option>
                      <option value="digest">汇总发送</option>
                      <option value="disabled">关闭</option>
                    </select>
                    <input id="policy-info-interval" type="number" class="input" placeholder="间隔分钟" value="30" />
                    <label class="flex items-center gap-2 text-sm muted">
                      <input id="policy-info-aggregate" type="checkbox" class="accent-emerald-500" checked />
                      汇总同类消息
                    </label>
                  </div>
                </div>
              </div>

              <div class="mt-6 rounded-2xl border border-gray-800 p-4 bg-gray-950">
                <h4 class="font-medium mb-4">按类型覆盖策略（可选）</h4>
                <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label class="block text-sm muted mb-2">Resolved 恢复通知模式</label>
                    <select id="policy-resolved-mode" class="input">
                      <option value="realtime">实时发送</option>
                      <option value="digest">汇总发送</option>
                      <option value="disabled">关闭</option>
                    </select>
                  </div>
                  <div>
                    <label class="block text-sm muted mb-2">Resolved 间隔分钟</label>
                    <input id="policy-resolved-interval" type="number" class="input" value="0" />
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div class="border-t border-gray-800 pt-8 mt-8">
            <div class="flex items-center justify-between mb-4">
              <h3 class="text-lg font-medium">用户日志推送</h3>
              <label class="flex items-center gap-2 text-sm muted">
                <input id="user-log-enabled" type="checkbox" class="accent-emerald-500" />
                启用
              </label>
            </div>

            <p class="text-sm muted mb-6">这是发给用户看的运行日志/摘要，不是系统内部 logpush</p>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div class="rounded-2xl border border-gray-800 p-4 bg-gray-950">
                <h4 class="font-medium mb-3">发送频率</h4>
                <div class="space-y-3">
                  <select id="user-log-mode" class="input">
                    <option value="disabled">关闭</option>
                    <option value="realtime">实时发送</option>
                    <option value="digest">汇总发送</option>
                  </select>
                  <input id="user-log-interval" type="number" class="input" value="60" placeholder="汇总间隔分钟" />
                </div>
              </div>

              <div class="rounded-2xl border border-gray-800 p-4 bg-gray-950">
                <h4 class="font-medium mb-3">过滤规则</h4>
                <div class="space-y-3">
                  <label class="block text-sm muted">日志级别（逗号分隔）</label>
                  <input id="user-log-levels" class="input" placeholder="info,warning,error" />
                  <label class="block text-sm muted">事件类型（逗号分隔，可空）</label>
                  <input id="user-log-event-types" class="input" placeholder="provider_failed,queue_job_error" />
                </div>
              </div>
            </div>

            <div class="mt-6 grid grid-cols-1 md:grid-cols-2 gap-6">
              <div class="rounded-2xl border border-gray-800 p-4 bg-gray-950">
                <div class="flex items-center justify-between mb-3">
                  <h4 class="font-medium">Webhook 推送</h4>
                  <label class="flex items-center gap-2 text-sm muted">
                    <input id="user-log-webhook-enabled" type="checkbox" class="accent-emerald-500" />
                    启用
                  </label>
                </div>
                <div class="space-y-3">
                  <input id="user-log-webhook-url" type="text" class="input" placeholder="https://example.com/user-log-webhook" />
                  <input id="user-log-webhook-secret" type="password" class="input" placeholder="可选 Bearer Token" />
                </div>
              </div>

              <div class="rounded-2xl border border-gray-800 p-4 bg-gray-950">
                <div class="flex items-center justify-between mb-3">
                  <h4 class="font-medium">邮件推送</h4>
                  <label class="flex items-center gap-2 text-sm muted">
                    <input id="user-log-email-enabled" type="checkbox" class="accent-emerald-500" />
                    启用
                  </label>
                </div>
                <div class="space-y-3">
                  <input id="user-log-email-to" type="email" class="input" placeholder="user@example.com" />
                </div>
              </div>
            </div>

            <div class="mt-6 rounded-2xl border border-gray-800 p-4 bg-gray-950">
              <div class="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                <div>
                  <h4 class="font-medium">测试用户日志推送</h4>
                  <p class="text-sm muted mt-1">手动触发一条用户日志，验证 webhook / 邮件及汇总策略是否生效</p>
                </div>
                <div class="flex flex-wrap gap-3">
                  <select id="test-user-log-level" class="input" style="min-width: 140px;">
                    <option value="info">info</option>
                    <option value="warning">warning</option>
                    <option value="error">error</option>
                  </select>
                  <button id="send-test-user-log-btn" class="btn px-5 py-3 bg-cyan-500 hover:bg-cyan-600 text-white font-medium">
                    发送测试用户日志
                  </button>
                </div>
              </div>

              <div class="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
                <input id="test-user-log-type" class="input" placeholder="日志类型（可选）" value="manual_test" />
                <input id="test-user-log-message" class="input" placeholder="日志内容（可选）" value="这是一条手动触发的用户日志推送测试消息。" />
              </div>

              <div class="mt-4">
                <label class="block text-sm muted mb-2">测试 Meta（JSON，可选）</label>
                <textarea id="test-user-log-meta" class="textarea font-mono" placeholder='{"operator":"admin","env":"production"}'></textarea>
              </div>

              <div class="mt-4">
                <div class="text-sm muted mb-2">测试结果</div>
                <pre id="test-user-log-result" class="rounded-2xl bg-gray-900 border border-gray-800 p-4 text-xs whitespace-pre-wrap">等待触发...</pre>
              </div>
            </div>
          </div>
          <div class="flex flex-col md:flex-row gap-4 mt-8">
            <button id="save-config-btn" class="btn flex-1 bg-emerald-500 hover:bg-emerald-600 py-4 text-lg font-semibold text-white">
              保存全部配置
            </button>
            <button id="reload-config-btn" class="btn px-6 py-4 bg-gray-800 hover:bg-gray-700 font-medium">
              重新拉取配置
            </button>
          </div>
        </section>
      </div>

      <div class="space-y-8">
        <section class="card p-6">
          <h2 class="text-xl font-semibold mb-2">测试发信</h2>
          <p class="text-sm muted mb-6">调用公开发信接口，验证鉴权、限流、队列链路是否正常</p>

          <form id="test-form" class="space-y-4">
            <div>
              <label class="block text-sm muted mb-2">Send API Key</label>
              <input id="test-api-key" type="password" class="input" placeholder="x-api-key" />
            </div>
            <div>
              <label class="block text-sm muted mb-2">收件人</label>
              <input id="test-to" type="email" class="input" placeholder="user@example.com" />
            </div>
            <div>
              <label class="block text-sm muted mb-2">主题</label>
              <input id="test-subject" type="text" class="input" placeholder="测试邮件主题" />
            </div>
            <div>
              <label class="block text-sm muted mb-2">HTML 正文</label>
              <textarea id="test-body" class="textarea font-mono" placeholder="<h1>Hello</h1><p>Test</p>"></textarea>
            </div>

            <button id="test-send-btn" type="submit" class="btn w-full bg-blue-500 hover:bg-blue-600 py-4 font-semibold text-white">
              发送测试邮件
            </button>
          </form>

          <div class="mt-5">
            <div class="text-sm muted mb-2">返回结果</div>
            <pre id="test-result" class="rounded-2xl bg-gray-950 border border-gray-800 p-4 text-xs overflow-x-auto whitespace-pre-wrap text-gray-200">等待发送...</pre>
          </div>
        </section>

        <section class="card p-6">
          <h2 class="text-xl font-semibold mb-2">当前配置摘要</h2>
          <p class="text-sm muted mb-4">便于快速检查当前启用状态</p>
          <div id="config-summary" class="space-y-3 text-sm"></div>
        </section>
        <section class="card p-6">
          <div class="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 class="text-xl font-semibold">投递事件 / 回执记录</h2>
              <p class="text-sm muted mt-1">查看邮件最新状态，并展开查看完整事件时间线</p>
            </div>
            <button id="reload-events-btn" class="btn px-4 py-2 bg-gray-800 hover:bg-gray-700">刷新事件</button>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4">
            <input id="events-filter-to" class="input" placeholder="按收件人筛选" />
            <input id="events-filter-request-id" class="input" placeholder="按 requestId 筛选" />
            <select id="events-filter-status" class="input">
              <option value="">全部状态</option>
              <option value="sent">sent</option>
              <option value="delivered">delivered</option>
              <option value="bounced">bounced</option>
              <option value="complained">complained</option>
              <option value="deferred">deferred</option>
            </select>
            <select id="events-filter-provider" class="input">
              <option value="">全部 Provider</option>
              <option value="resend">resend</option>
              <option value="graph">graph</option>
              <option value="smtp">smtp</option>
            </select>
          </div>

          <div class="flex flex-wrap gap-3 mb-4">
            <button id="apply-events-filter-btn" class="btn px-4 py-2 bg-blue-500 hover:bg-blue-600 text-white">应用筛选</button>
            <button id="reset-events-filter-btn" class="btn px-4 py-2 bg-gray-800 hover:bg-gray-700 text-white">重置</button>
          </div>

          <div id="events-pagination" class="mt-4 flex items-center justify-between gap-3"></div>

          <div id="events-empty" class="hidden rounded-2xl border border-dashed border-gray-700 px-4 py-5 text-sm muted">
            当前还没有投递事件
          </div>

          <div id="events-list" class="space-y-4"></div>
        </section>
        <section class="card p-6">
          <div class="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 class="text-xl font-semibold">死信队列记录</h2>
              <p class="text-sm muted mt-1">查看最终失败的邮件，并支持一键重放</p>
            </div>
            <button id="reload-dlq-btn" class="btn px-4 py-2 bg-gray-800 hover:bg-gray-700">刷新 DLQ</button>
          </div>、
          <div class="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
            <input id="dlq-filter-to" class="input" placeholder="按收件人筛选" />
            <input id="dlq-filter-request-id" class="input" placeholder="按 requestId 筛选" />
            <input id="dlq-filter-reason" class="input" placeholder="按失败原因筛选" />
          </div>

          <div class="flex flex-wrap gap-3 mb-4">
            <button id="apply-dlq-filter-btn" class="btn px-4 py-2 bg-blue-500 hover:bg-blue-600 text-white">应用筛选</button>
            <button id="reset-dlq-filter-btn" class="btn px-4 py-2 bg-gray-800 hover:bg-gray-700 text-white">重置</button>
          </div>

          <div id="dlq-pagination" class="mt-4 flex items-center justify-between gap-3"></div>
          
          <div id="dlq-empty" class="hidden rounded-2xl border border-dashed border-gray-700 px-4 py-5 text-sm muted">
            当前没有 DLQ 记录
          </div>

          <div id="dlq-list" class="space-y-4"></div>
        </section>
      </div>
    </div>
  </div>

  <script>
    const state = {
      config: {
        resend: { enabled: true, apiKey: '', fromEmail: '' },
        graph: { enabled: true, tenantId: '', clientId: '', clientSecret: '', fromEmail: '' },
        smtps: []
      },
      stats: null,
      dashboard: null,
      events: {
        page: 1,
        limit: 10,
        total: 0,
        filters: {
          to: '',
          requestId: '',
          status: '',
          provider: ''
        }
      },
      dlq: {
        page: 1,
        limit: 10,
        total: 0,
        filters: {
          to: '',
          requestId: '',
          reason: ''
        }
      }
    };

    const secret = new URL(location.href).searchParams.get('secret') || '';
    const origin = location.origin;

    function escapeHtml(value) {
      return String(value ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
    }

    function escapeHtmlAttr(value) {
      return escapeHtml(value).replaceAll('\x60', '&#96;');
    }

    function normalizeConfig(config = {}) {
      return {
        resend: {
          enabled: config.resend?.enabled !== false,
          apiKey: config.resend?.apiKey || '',
          fromEmail: config.resend?.fromEmail || ''
        },
        graph: {
          enabled: config.graph?.enabled !== false,
          tenantId: config.graph?.tenantId || '',
          clientId: config.graph?.clientId || '',
          clientSecret: config.graph?.clientSecret || '',
          fromEmail: config.graph?.fromEmail || ''
        },
        smtps: Array.isArray(config.smtps) ? config.smtps : [],
        logpush: {
          enabled: config.logpush?.enabled === true,
          endpoint: config.logpush?.endpoint || '',
          apiKey: config.logpush?.apiKey || '',
          sampleRate: Number(config.logpush?.sampleRate || 1)
        },
        storage: {
          saveRawPayloads: config.storage?.saveRawPayloads === true,
          saveMailBodyToR2: config.storage?.saveMailBodyToR2 === true,
          rawRetentionDays: Number(config.storage?.rawRetentionDays || 30)
        },
        alerts: {
          enabled: config.alerts?.enabled === true,
          channels: {
            webhook: {
              enabled: config.alerts?.channels?.webhook?.enabled === true,
              url: config.alerts?.channels?.webhook?.url || '',
              secret: config.alerts?.channels?.webhook?.secret || ''
            },
            email: {
              enabled: config.alerts?.channels?.email?.enabled === true,
              to: config.alerts?.channels?.email?.to || ''
            },
            opsWebhook: {
              enabled: config.alerts?.channels?.opsWebhook?.enabled === true,
              url: config.alerts?.channels?.opsWebhook?.url || '',
              secret: config.alerts?.channels?.opsWebhook?.secret || '',
              template: config.alerts?.channels?.opsWebhook?.template || ''
            },
            restfulApi: {
              enabled: config.alerts?.channels?.restfulApi?.enabled === true,
              url: config.alerts?.channels?.restfulApi?.url || '',
              method: config.alerts?.channels?.restfulApi?.method || 'POST',
              headersJson: config.alerts?.channels?.restfulApi?.headersJson || '',
              bodyTemplate: config.alerts?.channels?.restfulApi?.bodyTemplate || ''
            }
          },
          rules: {
            bounced10m: Number(config.alerts?.rules?.bounced10m || 20),
            dlq10m: Number(config.alerts?.rules?.dlq10m || 10),
            complained10m: Number(config.alerts?.rules?.complained10m || 1),
            providerSuccessRate10m: Number(config.alerts?.rules?.providerSuccessRate10m || 80),
            avgAttempts10m: Number(config.alerts?.rules?.avgAttempts10m || 2)
          },
          cooldownMinutes: Number(config.alerts?.cooldownMinutes || 10)
        },
        notificationPolicies: {
          enabled: config.notificationPolicies?.enabled !== false,
          bySeverity: {
            critical: {
              mode: config.notificationPolicies?.bySeverity?.critical?.mode || 'realtime',
              intervalMinutes: Number(config.notificationPolicies?.bySeverity?.critical?.intervalMinutes || 0),
              aggregate: config.notificationPolicies?.bySeverity?.critical?.aggregate === true
            },
            warning: {
              mode: config.notificationPolicies?.bySeverity?.warning?.mode || 'digest',
              intervalMinutes: Number(config.notificationPolicies?.bySeverity?.warning?.intervalMinutes || 5),
              aggregate: config.notificationPolicies?.bySeverity?.warning?.aggregate !== false
            },
            info: {
              mode: config.notificationPolicies?.bySeverity?.info?.mode || 'digest',
              intervalMinutes: Number(config.notificationPolicies?.bySeverity?.info?.intervalMinutes || 30),
              aggregate: config.notificationPolicies?.bySeverity?.info?.aggregate !== false
            }
          },
          byType: {
            resolved: {
              mode: config.notificationPolicies?.byType?.resolved?.mode || 'realtime',
              intervalMinutes: Number(config.notificationPolicies?.byType?.resolved?.intervalMinutes || 0),
              aggregate: false
            }
          }
        },
        userLogDelivery: {
          enabled: config.userLogDelivery?.enabled === true,
          channels: {
            webhook: {
              enabled: config.userLogDelivery?.channels?.webhook?.enabled === true,
              url: config.userLogDelivery?.channels?.webhook?.url || '',
              secret: config.userLogDelivery?.channels?.webhook?.secret || ''
            },
            email: {
              enabled: config.userLogDelivery?.channels?.email?.enabled === true,
              to: config.userLogDelivery?.channels?.email?.to || ''
            }
          },
          frequency: {
            mode: config.userLogDelivery?.frequency?.mode || 'disabled',
            intervalMinutes: Number(config.userLogDelivery?.frequency?.intervalMinutes || 60)
          },
          filters: {
            levels: Array.isArray(config.userLogDelivery?.filters?.levels)
              ? config.userLogDelivery.filters.levels
              : [],
            eventTypes: Array.isArray(config.userLogDelivery?.filters?.eventTypes)
              ? config.userLogDelivery.filters.eventTypes
              : []
          }
        }
      };
    }

    function showPageMessage(type, message) {
      const el = document.getElementById('page-message');
      el.classList.remove('hidden', 'bg-red-950', 'border-red-800', 'text-red-200', 'bg-emerald-950', 'border-emerald-800', 'text-emerald-200', 'bg-yellow-950', 'border-yellow-800', 'text-yellow-200', 'border');
      el.classList.add('border');

      if (type === 'error') {
        el.classList.add('bg-red-950', 'border-red-800', 'text-red-200');
      } else if (type === 'success') {
        el.classList.add('bg-emerald-950', 'border-emerald-800', 'text-emerald-200');
      } else {
        el.classList.add('bg-yellow-950', 'border-yellow-800', 'text-yellow-200');
      }

      el.textContent = message;
    }

    function clearPageMessage() {
      document.getElementById('page-message').classList.add('hidden');
    }

    async function api(path, options = {}) {
      const hasQuery = path.includes('?');
      const url = path + (hasQuery ? '&' : '?') + 'secret=' + encodeURIComponent(secret);

      const response = await fetch(url, options);
      const contentType = response.headers.get('content-type') || '';
      const data = contentType.includes('application/json')
        ? await response.json()
        : await response.text();

      if (!response.ok) {
        const message = typeof data === 'string'
          ? data
          : (data.message || data.error || '请求失败');
        throw new Error(message);
      }

      return data;
    }

    function setButtonLoading(button, loading, loadingText, defaultText) {
      button.disabled = loading;
      button.textContent = loading ? loadingText : defaultText;
    }

    function validateEmail(email) {
      return /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(String(email || '').trim());
    }

    function renderStats() {
      const stats = state.stats || { resend: 0, graph: 0, smtp: 0, resendLimit: 0, today: '-' };
      const items = [
        { title: 'Resend 今日发送', value: stats.resend ?? 0, desc: '主通道用量', color: 'text-red-400' },
        { title: 'Graph 今日发送', value: stats.graph ?? 0, desc: '微软通道用量', color: 'text-blue-400' },
        { title: 'SMTP 今日发送', value: stats.smtp ?? 0, desc: 'SMTP 兜底用量', color: 'text-orange-400' },
        { title: 'Resend 日额度', value: stats.resendLimit ?? 0, desc: '限制参考值', color: 'text-emerald-400' }
      ];

      document.getElementById('stats-cards').innerHTML = items.map(item => \`
        <div class="card p-5">
          <div class="text-sm muted">\${escapeHtml(item.title)}</div>
          <div class="mt-2 text-3xl font-bold \${escapeHtml(item.color)}">\${escapeHtml(item.value)}</div>
          <div class="mt-2 text-xs muted">\${escapeHtml(item.desc)} · 日期：\${escapeHtml(stats.today || '-')}</div>
        </div>
      \`).join('');
    }

    function renderConfigToForm() {
      const config = state.config || {};
      const resend = config.resend || {};
      const graph = config.graph || {};

      document.getElementById('resend-enabled').checked = resend.enabled !== false;
      document.getElementById('resend-key').value = resend.apiKey || '';
      document.getElementById('resend-from').value = resend.fromEmail || '';

      document.getElementById('graph-enabled').checked = graph.enabled !== false;
      document.getElementById('graph-tenant').value = graph.tenantId || '';
      document.getElementById('graph-client').value = graph.clientId || '';
      document.getElementById('graph-secret').value = graph.clientSecret || '';
      document.getElementById('graph-from').value = graph.fromEmail || '';
      
      document.getElementById('logpush-enabled').checked = config.logpush?.enabled === true;
      document.getElementById('logpush-endpoint').value = config.logpush?.endpoint || '';
      document.getElementById('logpush-api-key').value = config.logpush?.apiKey || '';
      document.getElementById('logpush-sample-rate').value = String(config.logpush?.sampleRate || 1);
      
      document.getElementById('storage-save-raw').checked = config.storage?.saveRawPayloads === true;
      document.getElementById('storage-save-body').checked = config.storage?.saveMailBodyToR2 === true;
      document.getElementById('storage-retention-days').value = String(config.storage?.rawRetentionDays || 30);
      
      document.getElementById('alerts-enabled').checked = config.alerts?.enabled === true;
      document.getElementById('alert-bounced10m').value = String(config.alerts?.rules?.bounced10m || 20);
      document.getElementById('alert-dlq10m').value = String(config.alerts?.rules?.dlq10m || 10);
      document.getElementById('alert-complained10m').value = String(config.alerts?.rules?.complained10m || 1);
      document.getElementById('alert-provider-success-rate').value = String(config.alerts?.rules?.providerSuccessRate10m || 80);
      document.getElementById('alert-avg-attempts').value = String(config.alerts?.rules?.avgAttempts10m || 2);
      document.getElementById('alert-cooldown-minutes').value = String(config.alerts?.cooldownMinutes || 10);

      document.getElementById('alert-webhook-enabled').checked = config.alerts?.channels?.webhook?.enabled === true;
      document.getElementById('alert-webhook-url').value = config.alerts?.channels?.webhook?.url || '';
      document.getElementById('alert-webhook-secret').value = config.alerts?.channels?.webhook?.secret || '';

      document.getElementById('alert-email-enabled').checked = config.alerts?.channels?.email?.enabled === true;
      document.getElementById('alert-email-to').value = config.alerts?.channels?.email?.to || '';
      
      document.getElementById('alert-ops-enabled').checked = config.alerts?.channels?.opsWebhook?.enabled === true;
      document.getElementById('alert-ops-url').value = config.alerts?.channels?.opsWebhook?.url || '';
      document.getElementById('alert-ops-secret').value = config.alerts?.channels?.opsWebhook?.secret || '';
      document.getElementById('alert-ops-template').value = config.alerts?.channels?.opsWebhook?.template || '';

      document.getElementById('alert-rest-enabled').checked = config.alerts?.channels?.restfulApi?.enabled === true;
      document.getElementById('alert-rest-url').value = config.alerts?.channels?.restfulApi?.url || '';
      document.getElementById('alert-rest-method').value = config.alerts?.channels?.restfulApi?.method || 'POST';
      document.getElementById('alert-rest-headers').value = config.alerts?.channels?.restfulApi?.headersJson || '';
      document.getElementById('alert-rest-template').value = config.alerts?.channels?.restfulApi?.bodyTemplate || '';
      
      document.getElementById('policy-critical-mode').value = config.notificationPolicies?.bySeverity?.critical?.mode || 'realtime';
      document.getElementById('policy-critical-interval').value = String(config.notificationPolicies?.bySeverity?.critical?.intervalMinutes || 0);
      document.getElementById('policy-critical-aggregate').checked = config.notificationPolicies?.bySeverity?.critical?.aggregate === true;

      document.getElementById('policy-warning-mode').value = config.notificationPolicies?.bySeverity?.warning?.mode || 'digest';
      document.getElementById('policy-warning-interval').value = String(config.notificationPolicies?.bySeverity?.warning?.intervalMinutes || 5);
      document.getElementById('policy-warning-aggregate').checked = config.notificationPolicies?.bySeverity?.warning?.aggregate !== false;

      document.getElementById('policy-info-mode').value = config.notificationPolicies?.bySeverity?.info?.mode || 'digest';
      document.getElementById('policy-info-interval').value = String(config.notificationPolicies?.bySeverity?.info?.intervalMinutes || 30);
      document.getElementById('policy-info-aggregate').checked = config.notificationPolicies?.bySeverity?.info?.aggregate !== false;

      document.getElementById('policy-resolved-mode').value = config.notificationPolicies?.byType?.resolved?.mode || 'realtime';
      document.getElementById('policy-resolved-interval').value = String(config.notificationPolicies?.byType?.resolved?.intervalMinutes || 0);

      document.getElementById('user-log-enabled').checked = config.userLogDelivery?.enabled === true;
      document.getElementById('user-log-mode').value = config.userLogDelivery?.frequency?.mode || 'disabled';
      document.getElementById('user-log-interval').value = String(config.userLogDelivery?.frequency?.intervalMinutes || 60);

      document.getElementById('user-log-levels').value = (config.userLogDelivery?.filters?.levels || []).join(',');
      document.getElementById('user-log-event-types').value = (config.userLogDelivery?.filters?.eventTypes || []).join(',');

      document.getElementById('user-log-webhook-enabled').checked = config.userLogDelivery?.channels?.webhook?.enabled === true;
      document.getElementById('user-log-webhook-url').value = config.userLogDelivery?.channels?.webhook?.url || '';
      document.getElementById('user-log-webhook-secret').value = config.userLogDelivery?.channels?.webhook?.secret || '';

      document.getElementById('user-log-email-enabled').checked = config.userLogDelivery?.channels?.email?.enabled === true;
      document.getElementById('user-log-email-to').value = config.userLogDelivery?.channels?.email?.to || '';
      
      renderSmtpList();
      renderSummary();

      const status = document.getElementById('config-status');
      status.textContent = '已加载';
    }

    function renderSmtpList() {
      const list = document.getElementById('smtp-list');
      const empty = document.getElementById('smtp-empty');
      const smtps = Array.isArray(state.config.smtps) ? state.config.smtps : [];

      if (!smtps.length) {
        list.innerHTML = '';
        empty.classList.remove('hidden');
        return;
      }

      empty.classList.add('hidden');
      list.innerHTML = smtps.map((smtp, index) => \`
        <div class="rounded-2xl border border-gray-800 bg-gray-950 p-5">
          <div class="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
            <div class="space-y-2">
              <div class="flex items-center gap-2 flex-wrap">
                <div class="font-semibold text-white">\${escapeHtml(smtp.name || '未命名 SMTP')}</div>
                <span class="tag">#\${index + 1}</span>
                <span class="tag">\${escapeHtml(smtp.host || '')}</span>
              </div>
              <div class="text-sm muted">用户：\${escapeHtml(smtp.user || '-')}</div>
              <div class="text-sm muted">端口：\${escapeHtml(smtp.port || 465)} · secure：\${smtp.secure !== false ? 'true' : 'false'} · startTls：\${smtp.startTls === true ? 'true' : 'false'}</div>
            </div>
            <button data-id="\${escapeHtml(smtp.id || '')}" class="delete-smtp-btn btn px-4 py-2 bg-red-500 hover:bg-red-600 text-white">
              删除
            </button>
          </div>
        </div>
      \`).join('');

      list.querySelectorAll('.delete-smtp-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-id');
          deleteSmtp(id);
        });
      });
    }

    function renderSummary() {
      const config = state.config;
      const smtps = Array.isArray(config.smtps) ? config.smtps : [];
      const summary = [
        {
          title: 'Resend',
          value: config.resend?.enabled !== false
            ? (config.resend?.fromEmail ? '已启用' : '已启用但未完整配置')
            : '已关闭'
        },
        {
          title: 'Graph',
          value: config.graph?.enabled !== false
            ? (config.graph?.fromEmail ? '已启用' : '已启用但未完整配置')
            : '已关闭'
        },
        {
          title: 'SMTP 数量',
          value: String(smtps.length)
        }
      ];

      document.getElementById('config-summary').innerHTML = summary.map(item => \`
        <div class="flex items-center justify-between gap-4 rounded-xl bg-gray-950 border border-gray-800 px-4 py-3">
          <span class="muted">\${escapeHtml(item.title)}</span>
          <span class="text-white">\${escapeHtml(item.value)}</span>
        </div>
      \`).join('');
    }

    function collectConfigFromForm() {
      const next = {
        notificationPolicies: {
          enabled: true,
          bySeverity: {
            critical: {
              mode: document.getElementById('policy-critical-mode').value,
              intervalMinutes: Number(document.getElementById('policy-critical-interval').value || 0),
              aggregate: document.getElementById('policy-critical-aggregate').checked
            },
            warning: {
              mode: document.getElementById('policy-warning-mode').value,
              intervalMinutes: Number(document.getElementById('policy-warning-interval').value || 5),
              aggregate: document.getElementById('policy-warning-aggregate').checked
            },
            info: {
              mode: document.getElementById('policy-info-mode').value,
              intervalMinutes: Number(document.getElementById('policy-info-interval').value || 30),
              aggregate: document.getElementById('policy-info-aggregate').checked
            }
          },
          byType: {
            resolved: {
              mode: document.getElementById('policy-resolved-mode').value,
              intervalMinutes: Number(document.getElementById('policy-resolved-interval').value || 0),
              aggregate: false
            }
          }
        },
        userLogDelivery: {
          enabled: document.getElementById('user-log-enabled').checked,
          channels: {
            webhook: {
              enabled: document.getElementById('user-log-webhook-enabled').checked,
              url: document.getElementById('user-log-webhook-url').value.trim(),
              secret: document.getElementById('user-log-webhook-secret').value.trim()
            },
            email: {
              enabled: document.getElementById('user-log-email-enabled').checked,
              to: document.getElementById('user-log-email-to').value.trim()
            }
          },
          frequency: {
            mode: document.getElementById('user-log-mode').value,
            intervalMinutes: Number(document.getElementById('user-log-interval').value || 60)
          },
          filters: {
            levels: document.getElementById('user-log-levels').value
              .split(',')
              .map(x => x.trim())
              .filter(Boolean),
            eventTypes: document.getElementById('user-log-event-types').value
              .split(',')
              .map(x => x.trim())
              .filter(Boolean)
          }
        },
        resend: {
          enabled: document.getElementById('resend-enabled').checked,
          apiKey: document.getElementById('resend-key').value.trim(),
          fromEmail: document.getElementById('resend-from').value.trim()
        },
        graph: {
          enabled: document.getElementById('graph-enabled').checked,
          tenantId: document.getElementById('graph-tenant').value.trim(),
          clientId: document.getElementById('graph-client').value.trim(),
          clientSecret: document.getElementById('graph-secret').value.trim(),
          fromEmail: document.getElementById('graph-from').value.trim()
        },
        smtps: Array.isArray(state.config.smtps) ? state.config.smtps : [],
        logpush: {
          enabled: document.getElementById('logpush-enabled').checked,
          endpoint: document.getElementById('logpush-endpoint').value.trim(),
          apiKey: document.getElementById('logpush-api-key').value.trim(),
          sampleRate: Number(document.getElementById('logpush-sample-rate').value || 1)
        },
        storage: {
          saveRawPayloads: document.getElementById('storage-save-raw').checked,
          saveMailBodyToR2: document.getElementById('storage-save-body').checked,
          rawRetentionDays: Number(document.getElementById('storage-retention-days').value || 30)
        },
        alerts: {
          enabled: document.getElementById('alerts-enabled').checked,
          channels: {
            webhook: {
              enabled: document.getElementById('alert-webhook-enabled').checked,
              url: document.getElementById('alert-webhook-url').value.trim(),
              secret: document.getElementById('alert-webhook-secret').value.trim()
            },
            email: {
              enabled: document.getElementById('alert-email-enabled').checked,
              to: document.getElementById('alert-email-to').value.trim()
            },
            opsWebhook: {
              enabled: document.getElementById('alert-ops-enabled').checked,
              url: document.getElementById('alert-ops-url').value.trim(),
              secret: document.getElementById('alert-ops-secret').value.trim(),
              template: document.getElementById('alert-ops-template').value
            },
            restfulApi: {
              enabled: document.getElementById('alert-rest-enabled').checked,
              url: document.getElementById('alert-rest-url').value.trim(),
              method: document.getElementById('alert-rest-method').value.trim().toUpperCase() || 'POST',
              headersJson: document.getElementById('alert-rest-headers').value.trim(),
              bodyTemplate: document.getElementById('alert-rest-template').value
            }
          },
          rules: {
            bounced10m: Number(document.getElementById('alert-bounced10m').value || 20),
            dlq10m: Number(document.getElementById('alert-dlq10m').value || 10),
            complained10m: Number(document.getElementById('alert-complained10m').value || 1),
            providerSuccessRate10m: Number(document.getElementById('alert-provider-success-rate').value || 80),
            avgAttempts10m: Number(document.getElementById('alert-avg-attempts').value || 2)
          },
          cooldownMinutes: Number(document.getElementById('alert-cooldown-minutes').value || 10)
        }
      };

      return next;
    }

    function validateConfigOnClient(config) {
      const errors = [];
      const retention = Number(config.storage?.rawRetentionDays || 30);
      if (!Number.isInteger(retention) || retention < 1) {
        errors.push('原始数据保留天数必须为大于等于 1 的整数');
      }

      if (config.resend.enabled) {
        if (!config.resend.apiKey) errors.push('Resend API Key 不能为空');
        if (!config.resend.fromEmail) errors.push('Resend 发件邮箱不能为空');
        else if (!validateEmail(config.resend.fromEmail)) errors.push('Resend 发件邮箱格式错误');
      }

      if (config.graph.enabled) {
        if (!config.graph.tenantId) errors.push('Graph Tenant ID 不能为空');
        if (!config.graph.clientId) errors.push('Graph Client ID 不能为空');
        if (!config.graph.clientSecret) errors.push('Graph Client Secret 不能为空');
        if (!config.graph.fromEmail) errors.push('Graph 发件邮箱不能为空');
        else if (!validateEmail(config.graph.fromEmail)) errors.push('Graph 发件邮箱格式错误');
      }
      
      if (config.logpush?.enabled) {
        if (!config.logpush.endpoint) errors.push('Logpush endpoint 不能为空');
        const sr = Number(config.logpush.sampleRate || 1);
        if (!Number.isInteger(sr) || sr < 1) errors.push('Logpush sampleRate 必须为大于等于 1 的整数');
      }
      
      if (config.alerts?.enabled) {
        const cd = Number(config.alerts.cooldownMinutes || 10);
        if (!Number.isInteger(cd) || cd < 1) errors.push('告警冷却时间必须为大于等于 1 的整数');

        if (config.alerts.channels?.webhook?.enabled && !config.alerts.channels.webhook.url) {
          errors.push('启用 Webhook 告警时，Webhook URL 不能为空');
        }

        if (config.alerts.channels?.email?.enabled) {
          const to = config.alerts.channels.email.to || '';
          if (!to) errors.push('启用邮件告警时，收件邮箱不能为空');
          else if (!validateEmail(to)) errors.push('告警收件邮箱格式错误');
        }
      }
      
      if (config.alerts.channels?.opsWebhook?.enabled) {
        if (!config.alerts.channels.opsWebhook.url) errors.push('启用 Ops Webhook 时，URL 不能为空');
      }

      if (config.alerts.channels?.restfulApi?.enabled) {
        if (!config.alerts.channels.restfulApi.url) errors.push('启用 RESTful API 告警时，URL 不能为空');
        if (config.alerts.channels.restfulApi.headersJson) {
          try { JSON.parse(config.alerts.channels.restfulApi.headersJson); } catch {
            errors.push('RESTful API headersJson 不是合法 JSON');
          }
        }
      }
      
      ['critical', 'warning', 'info'].forEach(level => {
        const p = config.notificationPolicies?.bySeverity?.[level];
        if (!p) return;

        if (!['realtime', 'digest', 'disabled'].includes(p.mode)) {
          errors.push(\`通知策略 \${level} mode 不合法\`);
        }

        const iv = Number(p.intervalMinutes || 0);
        if (!Number.isInteger(iv) || iv < 0) {
          errors.push(\`通知策略 \${level} intervalMinutes 不合法\`);
        }
      });

      if (config.userLogDelivery?.enabled) {
        const mode = config.userLogDelivery?.frequency?.mode;
        if (!['disabled', 'realtime', 'digest'].includes(mode)) {
          errors.push('用户日志推送模式不合法');
        }

        const iv = Number(config.userLogDelivery?.frequency?.intervalMinutes || 60);
        if (!Number.isInteger(iv) || iv < 0) {
          errors.push('用户日志推送 intervalMinutes 不合法');
        }

        if (config.userLogDelivery?.channels?.webhook?.enabled && !config.userLogDelivery.channels.webhook.url) {
          errors.push('启用用户日志 Webhook 时，URL 不能为空');
        }

        if (config.userLogDelivery?.channels?.email?.enabled) {
          const to = config.userLogDelivery.channels.email.to || '';
          if (!to) errors.push('启用用户日志邮件推送时，收件邮箱不能为空');
          else if (!validateEmail(to)) errors.push('用户日志推送邮箱格式错误');
        }
      }
      
      for (let i = 0; i < config.smtps.length; i++) {
        const smtp = config.smtps[i];
        const index = i + 1;

        if (!smtp.host) errors.push(\`SMTP #\${index} host 不能为空\`);
        if (!smtp.user) errors.push(\`SMTP #\${index} user 不能为空\`);
        if (!smtp.pass) errors.push(\`SMTP #\${index} pass 不能为空\`);
        if (smtp.user && !validateEmail(smtp.user)) errors.push(\`SMTP #\${index} user 邮箱格式错误\`);

        const port = Number(smtp.port || 465);
        if (!Number.isInteger(port) || port < 1 || port > 65535) {
          errors.push(\`SMTP #\${index} port 不合法\`);
        }
      }

      return errors;
    }

    function addSmtpToState() {
      const name = document.getElementById('new-smtp-name').value.trim();
      const host = document.getElementById('new-smtp-host').value.trim();
      const port = Number(document.getElementById('new-smtp-port').value || 465);
      const user = document.getElementById('new-smtp-user').value.trim();
      const pass = document.getElementById('new-smtp-pass').value.trim();
      const secure = document.getElementById('new-smtp-secure').checked;
      const startTls = document.getElementById('new-smtp-starttls').checked;

      const errors = [];
      if (!host) errors.push('SMTP host 不能为空');
      if (!user) errors.push('SMTP user 不能为空');
      if (!pass) errors.push('SMTP pass 不能为空');
      if (user && !validateEmail(user)) errors.push('SMTP user 邮箱格式错误');
      if (!Number.isInteger(port) || port < 1 || port > 65535) errors.push('SMTP port 不合法');

      if (errors.length) {
        showPageMessage('error', errors.join('；'));
        return;
      }

      state.config.smtps = Array.isArray(state.config.smtps) ? state.config.smtps : [];
      state.config.smtps.push({
        id: 'smtp-' + Date.now(),
        name,
        host,
        port,
        user,
        pass,
        secure,
        startTls
      });

      clearSmtpForm();
      hideSmtpForm();
      renderSmtpList();
      renderSummary();
      showPageMessage('success', 'SMTP 已添加到当前页面配置，点击“保存全部配置”后才会写入服务端。');
    }

    function deleteSmtp(id) {
      state.config.smtps = (state.config.smtps || []).filter(item => item.id !== id);
      renderSmtpList();
      renderSummary();
      showPageMessage('warn', 'SMTP 已从当前页面配置移除，点击“保存全部配置”后才会写入服务端。');
    }

    function clearSmtpForm() {
      document.getElementById('new-smtp-name').value = '';
      document.getElementById('new-smtp-host').value = '';
      document.getElementById('new-smtp-port').value = '465';
      document.getElementById('new-smtp-user').value = '';
      document.getElementById('new-smtp-pass').value = '';
      document.getElementById('new-smtp-secure').checked = true;
      document.getElementById('new-smtp-starttls').checked = false;
    }

    function showSmtpForm() {
      document.getElementById('smtp-form-wrap').classList.remove('hidden');
    }

    function hideSmtpForm() {
      document.getElementById('smtp-form-wrap').classList.add('hidden');
    }

    async function loadAll() {
      clearPageMessage();
      document.getElementById('config-status').textContent = '加载中...';

      const [stats, config] = await Promise.all([
        api('/stats'),
        api('/admin/config')
      ]);

      state.stats = stats;
      state.config = normalizeConfig(config);

      renderStats();
      renderConfigToForm();

      await Promise.all([
        loadDashboard(),
        loadDlq(),
        loadEvents(),
        loadAlerts(),
        loadIncidents()
      ]);
    }

    async function saveAllConfig() {
      const button = document.getElementById('save-config-btn');
      const nextConfig = collectConfigFromForm();
      const errors = validateConfigOnClient(nextConfig);

      if (errors.length) {
        showPageMessage('error', errors.join('；'));
        return;
      }

      setButtonLoading(button, true, '保存中...', '保存全部配置');

      try {
        const data = await api('/admin/config', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(nextConfig)
        });

        state.config = nextConfig;
        renderSummary();
        showPageMessage('success', data.message || '配置已保存');
        await loadAll();
      } catch (error) {
        showPageMessage('error', '保存失败：' + error.message);
      } finally {
        setButtonLoading(button, false, '保存中...', '保存全部配置');
      }
    }

    async function testSendEmail(event) {
      event.preventDefault();

      const button = document.getElementById('test-send-btn');
      const apiKey = document.getElementById('test-api-key').value.trim();
      const to = document.getElementById('test-to').value.trim();
      const subject = document.getElementById('test-subject').value.trim();
      const body = document.getElementById('test-body').value;
      const resultEl = document.getElementById('test-result');

      if (!apiKey) {
        resultEl.textContent = '缺少 Send API Key';
        return;
      }
      if (!validateEmail(to)) {
        resultEl.textContent = '收件人邮箱格式错误';
        return;
      }
      if (!subject) {
        resultEl.textContent = '主题不能为空';
        return;
      }
      if (!body) {
        resultEl.textContent = '正文不能为空';
        return;
      }

      setButtonLoading(button, true, '发送中...', '发送测试邮件');
      resultEl.textContent = '正在发送...';

      try {
        const response = await fetch(origin + '/send', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey
          },
          body: JSON.stringify({ to, subject, body })
        });

        const contentType = response.headers.get('content-type') || '';
        const data = contentType.includes('application/json')
          ? await response.json()
          : await response.text();

        if (!response.ok) {
          const message = typeof data === 'string'
            ? data
            : (data.message || data.error || '发送失败');
          throw new Error(message);
        }

        resultEl.textContent = JSON.stringify(data, null, 2);
        showPageMessage('success', '测试发信请求已提交。若返回 queued=true，表示已进入队列。');
        await loadAll();
      } catch (error) {
        resultEl.textContent = '发送失败：' + error.message;
        showPageMessage('error', '测试发信失败：' + error.message);
      } finally {
        setButtonLoading(button, false, '发送中...', '发送测试邮件');
      }
    }
    
    async function loadEvents() {
      const q = new URLSearchParams({
        page: String(state.events.page),
        limit: String(state.events.limit)
      });

      if (state.events.filters.to) q.set('to', state.events.filters.to);
      if (state.events.filters.requestId) q.set('requestId', state.events.filters.requestId);
      if (state.events.filters.status) q.set('status', state.events.filters.status);
      if (state.events.filters.provider) q.set('provider', state.events.filters.provider);

      const data = await api('/admin/events?' + q.toString());
      state.events.total = Number(data.total || 0);
      renderEvents(data.items || []);
      renderEventsPagination();
    }
    
    async function loadDlq() {
      const q = new URLSearchParams({
        page: String(state.dlq.page),
        limit: String(state.dlq.limit)
      });

      if (state.dlq.filters.to) q.set('to', state.dlq.filters.to);
      if (state.dlq.filters.requestId) q.set('requestId', state.dlq.filters.requestId);
      if (state.dlq.filters.reason) q.set('reason', state.dlq.filters.reason);

      const data = await api('/admin/dlq?' + q.toString());
      state.dlq.total = Number(data.total || 0);
      renderDlq(data.items || []);
      renderDlqPagination();
    }
    
    async function loadDashboard() {
      const data = await api('/admin/dashboard');
      state.dashboard = data;
      renderDashboard();
    }
    
    async function loadAlerts() {
      const data = await api('/admin/alerts');
      renderAlerts(data.items || []);
    }

    function renderAlerts(items) {
      const list = document.getElementById('alerts-list');
      const empty = document.getElementById('alerts-empty');

      if (!items.length) {
        list.innerHTML = '';
        empty.classList.remove('hidden');
        return;
      }

      empty.classList.add('hidden');

      list.innerHTML = items.map(item => {
        const severity = String(item.severity || 'warning');
        const title = escapeHtml(item.title || '-');
        const message = escapeHtml(item.message || '-');
        const type = escapeHtml(item.alertType || '-');
        const statusValue = String(item.status || 'open');

        // ✅ status badge
        let statusBadge = '<span class="tag text-gray-300 border-gray-700 bg-gray-900">open</span>';
        if (statusValue === 'resolved') {
          statusBadge = '<span class="tag text-emerald-300 border-emerald-800 bg-emerald-950">resolved</span>';
        } else if (statusValue === 'test') {
          statusBadge = '<span class="tag text-blue-300 border-blue-800 bg-blue-950">test</span>';
        } else if (statusValue === 'open_repeat') {
          statusBadge = '<span class="tag text-yellow-300 border-yellow-800 bg-yellow-950">open_repeat</span>';
        }

        const createdAt = new Date(item.createdAt || Date.now()).toLocaleString();

        // ✅ severity badge next to severity & status
        let badge = '<span class="tag text-gray-300 border-gray-700 bg-gray-900">warning</span>';
        if (severity === 'critical') {
          badge = '<span class="tag text-red-300 border-red-800 bg-red-950">critical</span>';
        } else if (severity === 'warning') {
          badge = '<span class="tag text-yellow-300 border-yellow-800 bg-yellow-950">warning</span>';
        }

        let payload = '{}';
        try {
          payload = JSON.stringify(JSON.parse(item.payloadJson || '{}'), null, 2);
        } catch {
          // JSON 解析失败时使用默认空对象
        }

        return \`
          <div class="rounded-2xl border border-gray-800 bg-gray-950 p-4">
            <div class="flex items-start justify-between gap-3">
              <div>
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="font-semibold">\${title}</span>
                  \${badge}
                  \${statusBadge}
                </div>

                <div class="text-sm muted mt-2">\${message}</div>

                <div class="text-xs muted mt-2">
                  type: \${type} · \${createdAt}
                </div>
              </div>
            </div>

            <details class="mt-4">
              <summary class="cursor-pointer text-sm text-gray-300">展开 payload</summary>
              <pre class="mt-3 rounded-xl bg-gray-900 border border-gray-800 p-3 text-xs whitespace-pre-wrap">\${payload}</pre>
            </details>
          </div>
        \`;
      }).join('');
    }
    
    function renderDlq(items) {
      const list = document.getElementById('dlq-list');
      const empty = document.getElementById('dlq-empty');

      if (!items.length) {
        list.innerHTML = '';
        empty.classList.remove('hidden');
        return;
      }

      empty.classList.add('hidden');

      list.innerHTML = items.map(item => {
        const reason = escapeHtml(item.reason || '未知原因');
        const providerAttempts = escapeHtml(item.providerAttemptsJson || '{}');
        const requestId = escapeHtml(item.requestId || '');
        const to = escapeHtml(item.to || '');
        const subject = escapeHtml(item.subject || '');
        const rawR2Key = escapeHtml(item.rawR2Key || '');
        const bodyR2Key = escapeHtml(item.bodyR2Key || '');

        return \`
          <div class="rounded-2xl border border-gray-800 bg-gray-950 p-4" data-dlq-item data-request-id="\${requestId}">
            <div class="flex items-start justify-between gap-4">
              <div class="min-w-0">
                <div class="font-semibold break-all">\${subject}</div>
                <div class="text-sm muted mt-1 break-all">收件人：\${to}</div>
                <div class="text-xs muted mt-1 break-all">requestId：\${requestId}</div>
              </div>
              <div class="flex flex-col gap-2">
                <button
                  class="replay-dlq-btn btn px-4 py-2 bg-emerald-500 hover:bg-emerald-600 text-white"
                  data-action="replay"
                  data-request-id="\${requestId}">
                  一键重放
                </button>

                \${rawR2Key ? \`
                  <button
                    class="view-dlq-raw-btn btn px-4 py-2 bg-gray-800 hover:bg-gray-700 text-white"
                    data-action="view-dlq-raw"
                    data-raw-key="\${rawR2Key}">
                    查看失败原文
                  </button>
                \` : ''}

                \${bodyR2Key ? \`
                  <button
                    class="view-dlq-body-btn btn px-4 py-2 bg-gray-800 hover:bg-gray-700 text-white"
                    data-action="view-dlq-body"
                    data-body-key="\${bodyR2Key}">
                    查看邮件正文
                  </button>
                \` : ''}
              </div>
            </div>

            <details class="mt-4">
              <summary class="cursor-pointer text-sm text-yellow-300">展开失败详情</summary>
              <div class="mt-3 space-y-3">
                <div>
                  <div class="text-xs muted mb-1">失败原因</div>
                  <pre class="rounded-xl bg-gray-900 border border-gray-800 p-3 text-xs whitespace-pre-wrap">\${reason}</pre>
                </div>
                <div>
                  <div class="text-xs muted mb-1">Provider 尝试轨迹</div>
                  <pre class="rounded-xl bg-gray-900 border border-gray-800 p-3 text-xs whitespace-pre-wrap">\${providerAttempts}</pre>
                </div>
              </div>
            </details>

            <div class="dlq-raw-wrap hidden mt-4" data-role="dlq-raw-wrap"></div>
            <div class="dlq-body-wrap hidden mt-4" data-role="dlq-body-wrap"></div>
          </div>
        \`;
      }).join('');

      list.querySelectorAll('.replay-dlq-btn').forEach(btn => {
        btn.addEventListener('click', async () => {
          const requestId = btn.getAttribute('data-request-id');
          await replayDlq(requestId, btn);
        });
      });

      list.querySelectorAll('.view-dlq-raw-btn').forEach(btn => {
        btn.addEventListener('click', async () => {
          const item = btn.closest('[data-dlq-item]');
          if (!item) return;
          const wrap = item.querySelector('[data-role="dlq-raw-wrap"]');
          if (!wrap) return;

          const rawKey = btn.getAttribute('data-raw-key');

          if (!wrap.classList.contains('hidden') && wrap.dataset.loaded === '1') {
            wrap.classList.add('hidden');
            return;
          }

          wrap.classList.remove('hidden');
          wrap.innerHTML = '<div class="rounded-xl border border-gray-800 bg-gray-900 p-3 text-sm muted">加载失败原文中...</div>';

          try {
            const raw = await fetchRawObject(rawKey);
            renderRawContent(wrap, raw, rawKey);
          } catch (error) {
            wrap.innerHTML = '<div class="rounded-xl border border-red-900 bg-red-950/40 p-3 text-sm text-red-200">原始内容加载失败：' + escapeHtml(error.message) + '</div>';
          }
        });
      });

      list.querySelectorAll('.view-dlq-body-btn').forEach(btn => {
        btn.addEventListener('click', async () => {
          const item = btn.closest('[data-dlq-item]');
          if (!item) return;
          const wrap = item.querySelector('[data-role="dlq-body-wrap"]');
          if (!wrap) return;

          const bodyKey = btn.getAttribute('data-body-key');

          if (!wrap.classList.contains('hidden') && wrap.dataset.loaded === '1') {
            wrap.classList.add('hidden');
            return;
          }

          wrap.classList.remove('hidden');
          wrap.innerHTML = '<div class="rounded-xl border border-gray-800 bg-gray-900 p-3 text-sm muted">加载邮件正文中...</div>';

          try {
            const raw = await fetchRawObject(bodyKey);
            renderRawContent(wrap, raw, bodyKey);
          } catch (error) {
            wrap.innerHTML = '<div class="rounded-xl border border-red-900 bg-red-950/40 p-3 text-sm text-red-200">邮件正文加载失败：' + escapeHtml(error.message) + '</div>';
          }
        });
      });
    }
    function renderDashboard() {
      const data = state.dashboard || {};
      const dashboard = data.dashboard || {};
      const attempts = data.attempts || {};

      renderSimpleBarChart(
        'send-trend-chart',
        normalizeHourlySeries(dashboard.trendRows || []),
        '发送量'
      );

      renderSimpleBarChart(
        'dlq-trend-chart',
        normalizeHourlySeries(dashboard.dlqRows || []),
        'DLQ'
      );

      renderStatusDistribution(dashboard.statusRows || []);
      renderProviderDistribution(dashboard.providerRows || []);
      renderAttemptStats(attempts);
    }

    function normalizeHourlySeries(rows) {
      const now = Date.now();
      const currentBucket = Math.floor(now / 3600000);
      const map = new Map(rows.map(r => [Number(r.bucket), Number(r.count)]));

      const points = [];
      for (let i = 23; i >= 0; i--) {
        const bucket = currentBucket - i;
        points.push({
          label: String(new Date(bucket * 3600000).getHours()).padStart(2, '0') + ':00',
          value: map.get(bucket) || 0
        });
      }
      return points;
    }

    function renderSimpleBarChart(containerId, points, title) {
      const el = document.getElementById(containerId);
      if (!el) return;

      const max = Math.max(...points.map(p => p.value), 1);
      const height = 220;
      const barWidth = 18;
      const gap = 8;
      const chartWidth = points.length * (barWidth + gap) + 30;

      const bars = points.map((p, i) => {
        const h = Math.max((p.value / max) * 160, p.value > 0 ? 4 : 0);
        const x = 20 + i * (barWidth + gap);
        const y = 180 - h;

        return \`
          <g>
            <title>\${escapeHtml(p.label)}: \${escapeHtml(String(p.value))}</title>
            <rect x="\${x}" y="\${y}" width="\${barWidth}" height="\${h}" rx="4" fill="#10b981"></rect>
            \${p.value > 0 ? \`<text x="\${x + barWidth/2}" y="\${y - 5}" fill="#d1d5db" font-size="10" text-anchor="middle">\${p.value}</text>\` : ''}
            \${i % 4 === 0 ? \`<text x="\${x + barWidth/2}" y="198" fill="#9ca3af" font-size="9" text-anchor="middle">\${escapeHtml(p.label)}</text>\` : ''}
          </g>
        \`;
      }).join('');

      el.innerHTML = \`
        <div class="overflow-x-auto">
          <svg width="\${chartWidth}" height="\${height}" viewBox="0 0 \${chartWidth} \${height}" class="min-w-full">
            <line x1="10" y1="180" x2="\${chartWidth - 10}" y2="180" stroke="#374151" stroke-width="1"></line>
            \${bars}
          </svg>
        </div>
      \`;
    }

    function renderStatusDistribution(rows) {
      const el = document.getElementById('status-distribution');
      if (!el) return;

      if (!rows.length) {
        el.innerHTML = '<div class="text-sm muted">暂无状态数据</div>';
        return;
      }

      const total = rows.reduce((sum, r) => sum + Number(r.count || 0), 0);

      el.innerHTML = rows.map(r => {
        const name = escapeHtml(r.status || '-');
        const count = Number(r.count || 0);
        const pct = total > 0 ? ((count / total) * 100).toFixed(1) : '0.0';
        return \`
          <div>
            <div class="flex items-center justify-between text-sm mb-1">
              <span>\${name}</span>
              <span class="muted">\${count} / \${pct}%</span>
            </div>
            <div class="h-2 rounded-full bg-gray-800 overflow-hidden">
              <div class="h-full bg-emerald-500" style="width: \${pct}%;"></div>
            </div>
          </div>
        \`;
      }).join('');
    }

    function renderProviderDistribution(rows) {
      const el = document.getElementById('provider-distribution');
      if (!el) return;

      if (!rows.length) {
        el.innerHTML = '<div class="text-sm muted">暂无 Provider 数据</div>';
        return;
      }

      const total = rows.reduce((sum, r) => sum + Number(r.count || 0), 0);

      el.innerHTML = rows.map(r => {
        const name = escapeHtml(r.provider || '-');
        const count = Number(r.count || 0);
        const pct = total > 0 ? ((count / total) * 100).toFixed(1) : '0.0';
        return \`
          <div>
            <div class="flex items-center justify-between text-sm mb-1">
              <span>\${name}</span>
              <span class="muted">\${count} / \${pct}%</span>
            </div>
            <div class="h-2 rounded-full bg-gray-800 overflow-hidden">
              <div class="h-full bg-blue-500" style="width: \${pct}%;"></div>
            </div>
          </div>
        \`;
      }).join('');
    }

    function renderAttemptStats(attempts) {
      const el = document.getElementById('attempt-stats');
      if (!el) return;

      const totalMessages = attempts?.totalMessages ?? 0;
      const totalAttempts = attempts?.totalAttempts ?? 0;
      const avgAttempts = attempts?.avgAttempts ?? 0;

      el.innerHTML = \`
        <div class="rounded-xl border border-gray-800 bg-gray-950 px-4 py-3 flex items-center justify-between">
          <span class="muted">消息总数</span>
          <span>\${totalMessages}</span>
        </div>
        <div class="rounded-xl border border-gray-800 bg-gray-950 px-4 py-3 flex items-center justify-between">
          <span class="muted">总尝试次数</span>
          <span>\${totalAttempts}</span>
        </div>
        <div class="rounded-xl border border-gray-800 bg-gray-950 px-4 py-3 flex items-center justify-between">
          <span class="muted">平均尝试次数</span>
          <span>\${avgAttempts}</span>
        </div>
      \`;
    }

    async function replayDlq(requestId, button) {
      if (!requestId) return;

      setButtonLoading(button, true, '重放中...', '一键重放');

      try {
        const data = await api('/admin/dlq/replay', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ requestId })
        });

        showPageMessage('success', data.message || 'DLQ 已重放');
        await loadDlq();
      } catch (error) {
        showPageMessage('error', 'DLQ 重放失败：' + error.message);
      } finally {
        setButtonLoading(button, false, '重放中...', '一键重放');
      }
    }
    
    async function loadIncidents() {
      const data = await api('/admin/incidents');
      renderIncidents(data.items || []);
    }

    function renderIncidents(items) {
      const list = document.getElementById('incidents-list');
      const empty = document.getElementById('incidents-empty');

      if (!items.length) {
        list.innerHTML = '';
        empty.classList.remove('hidden');
        return;
      }

      empty.classList.add('hidden');

      list.innerHTML = items.map(item => {
        const title = escapeHtml(item.title || '-');
        const alertType = escapeHtml(item.alertType || '-');
        const severity = escapeHtml(item.severity || '-');
        const status = escapeHtml(item.status || '-');
        const firstAt = new Date(item.firstTriggeredAt || Date.now()).toLocaleString();
        const lastAt = new Date(item.lastTriggeredAt || Date.now()).toLocaleString();
        const resolvedAt = item.resolvedAt ? new Date(item.resolvedAt).toLocaleString() : '-';

        let badge = '<span class="tag">open</span>';
        if (status === 'resolved') {
          badge = '<span class="tag text-emerald-300 border-emerald-800 bg-emerald-950">resolved</span>';
        } else if (status === 'open') {
          badge = '<span class="tag text-red-300 border-red-800 bg-red-950">open</span>';
        }

        let severityBadge = '<span class="tag">warning</span>';
        if (severity === 'critical') {
          severityBadge = '<span class="tag text-red-300 border-red-800 bg-red-950">critical</span>';
        } else if (severity === 'warning') {
          severityBadge = '<span class="tag text-yellow-300 border-yellow-800 bg-yellow-950">warning</span>';
        } else if (severity === 'info') {
          severityBadge = '<span class="tag text-blue-300 border-blue-800 bg-blue-950">info</span>';
        }

        return \`
          <div class="rounded-2xl border border-gray-800 bg-gray-950 p-4">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="font-semibold">\${title}</span>
              \${badge}
              \${severityBadge}
            </div>
            <div class="text-xs muted mt-3">type: \${alertType}</div>
            <div class="text-xs muted mt-1">首次触发: \${firstAt}</div>
            <div class="text-xs muted mt-1">最后触发: \${lastAt}</div>
            <div class="text-xs muted mt-1">恢复时间: \${resolvedAt}</div>
          </div>
        \`;
      }).join('');
    }
    
    async function sendTestAlert() {
      const button = document.getElementById('send-test-alert-btn');
      const resultEl = document.getElementById('test-alert-result');

      const severity = document.getElementById('test-alert-severity').value.trim();
      const title = document.getElementById('test-alert-title').value.trim();
      const message = document.getElementById('test-alert-message').value.trim();
      const payloadText = document.getElementById('test-alert-payload').value.trim();

      let payload = {};
      if (payloadText) {
        try {
          payload = JSON.parse(payloadText);
        } catch {
          resultEl.textContent = '测试 Payload 不是合法 JSON';
          showPageMessage('error', '测试 Payload 不是合法 JSON');
          return;
        }
      }

      setButtonLoading(button, true, '发送中...', '发送测试告警');
      resultEl.textContent = '正在发送测试告警...';

      try {
        const data = await api('/admin/alerts/test', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            severity,
            title,
            message,
            payload
          })
        });

        resultEl.textContent = JSON.stringify(data, null, 2);
        showPageMessage('success', '测试告警已触发，请检查对应通知通道是否收到消息');
        await Promise.all([
          loadAlerts(),
          loadIncidents()
        ]);
      } catch (error) {
        resultEl.textContent = '测试告警发送失败：' + error.message;
        showPageMessage('error', '测试告警发送失败：' + error.message);
      } finally {
        setButtonLoading(button, false, '发送中...', '发送测试告警');
      }
    }
    
    function getStatusBadge(status) {
      const s = String(status || '').toLowerCase();

      if (s === 'sent') {
        return '<span class="tag text-blue-300 border-blue-800 bg-blue-950">sent</span>';
      }
      if (s === 'delivered') {
        return '<span class="tag text-emerald-300 border-emerald-800 bg-emerald-950">delivered</span>';
      }
      if (s === 'bounced') {
        return '<span class="tag text-red-300 border-red-800 bg-red-950">bounced</span>';
      }
      if (s === 'complained') {
        return '<span class="tag text-pink-300 border-pink-800 bg-pink-950">complained</span>';
      }
      if (s === 'deferred') {
        return '<span class="tag text-yellow-300 border-yellow-800 bg-yellow-950">deferred</span>';
      }

      return '<span class="tag">unknown</span>';
    }

    function renderEvents(items) {
      const list = document.getElementById('events-list');
      const empty = document.getElementById('events-empty');

      if (!items.length) {
        list.innerHTML = '';
        empty.classList.remove('hidden');
        return;
      }

      empty.classList.add('hidden');

      list.innerHTML = items.map(item => {
        const provider = escapeHtml(item.provider || 'unknown');
        const status = getStatusBadge(item.status || 'unknown');
        const to = escapeHtml(item.to || '-');
        const subject = escapeHtml(item.subject || '-');
        const reason = escapeHtml(item.reason || '');
        const messageId = escapeHtml(item.messageId || '');
        const requestId = escapeHtml(item.requestId || '');
        const createdAt = new Date(item.updatedAt || item.createdAt || Date.now()).toLocaleString();
        const rawR2Key = escapeHtml(item.rawR2Key || '');

        return \`
          <div class="rounded-2xl border border-gray-800 bg-gray-950 p-4" data-event-item data-message-id="\${messageId}">
            <div class="flex items-start justify-between gap-4">
              <div class="min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="font-semibold">\${provider}</span>
                  \${status}
                </div>
                <div class="text-sm muted mt-2 break-all">收件人：\${to}</div>
                <div class="text-sm muted mt-1 break-all">主题：\${subject}</div>
                <div class="text-xs muted mt-1 break-all">messageId：\${messageId}</div>
                <div class="text-xs muted mt-1 break-all">requestId：\${requestId}</div>
                <div class="text-xs muted mt-1">时间：\${escapeHtml(createdAt)}</div>
              </div>

              <div class="flex flex-col gap-2">
                <button
                  class="view-timeline-btn btn px-4 py-2 bg-blue-500 hover:bg-blue-600 text-white"
                  data-action="view-timeline"
                  data-message-id="\${messageId}">
                  查看时间线
                </button>

                \${rawR2Key ? \`
                  <button
                    class="view-raw-btn btn px-4 py-2 bg-gray-800 hover:bg-gray-700 text-white"
                    data-action="view-raw"
                    data-raw-key="\${rawR2Key}">
                    查看原始内容
                  </button>
                \` : ''}
              </div>
            </div>

            \${reason ? \`
              <div class="mt-3 rounded-xl bg-red-950/40 border border-red-900 px-3 py-2 text-xs text-red-200 whitespace-pre-wrap">\${reason}</div>
            \` : ''}

            <div class="timeline-wrap hidden mt-4" data-role="timeline-wrap">
              <div class="rounded-xl border border-gray-800 bg-gray-900 p-3 text-sm muted">加载时间线中...</div>
            </div>

            <div class="raw-wrap hidden mt-4" data-role="raw-wrap">
              <div class="rounded-xl border border-gray-800 bg-gray-900 p-3 text-sm muted">加载原始内容中...</div>
            </div>
          </div>
        \`;
      }).join('');

      list.querySelectorAll('.view-timeline-btn').forEach(btn => {
        btn.addEventListener('click', async () => {
          const item = btn.closest('[data-event-item]');
          if (!item) return;
          const wrap = item.querySelector('[data-role="timeline-wrap"]');
          if (!wrap) return;

          const messageId = btn.getAttribute('data-message-id');

          if (!wrap.classList.contains('hidden') && wrap.dataset.loaded === '1') {
            wrap.classList.add('hidden');
            return;
          }

          wrap.classList.remove('hidden');
          wrap.innerHTML = '<div class="rounded-xl border border-gray-800 bg-gray-900 p-3 text-sm muted">加载时间线中...</div>';

          try {
            const data = await api('/admin/events?messageId=' + encodeURIComponent(messageId));
            renderEventTimeline(wrap, data.items || []);
          } catch (error) {
            wrap.innerHTML = '<div class="rounded-xl border border-red-900 bg-red-950/40 p-3 text-sm text-red-200">时间线加载失败：' + escapeHtml(error.message) + '</div>';
          }
        });
      });

      list.querySelectorAll('.view-raw-btn').forEach(btn => {
        btn.addEventListener('click', async () => {
          const item = btn.closest('[data-event-item]');
          if (!item) return;
          const wrap = item.querySelector('[data-role="raw-wrap"]');
          if (!wrap) return;

          const rawKey = btn.getAttribute('data-raw-key');

          if (!wrap.classList.contains('hidden') && wrap.dataset.loaded === '1') {
            wrap.classList.add('hidden');
            return;
          }

          wrap.classList.remove('hidden');
          wrap.innerHTML = '<div class="rounded-xl border border-gray-800 bg-gray-900 p-3 text-sm muted">加载原始内容中...</div>';

          try {
            const raw = await fetchRawObject(rawKey);
            renderRawContent(wrap, raw, rawKey);
          } catch (error) {
            wrap.innerHTML = '<div class="rounded-xl border border-red-900 bg-red-950/40 p-3 text-sm text-red-200">原始内容加载失败：' + escapeHtml(error.message) + '</div>';
          }
        });
      });
    }

    function renderEventTimeline(container, items) {
      if (!items.length) {
        container.dataset.loaded = '1';
        container.innerHTML = '<div class="rounded-xl border border-gray-800 bg-gray-900 p-3 text-sm muted">没有找到时间线事件</div>';
        return;
      }

      container.dataset.loaded = '1';
      container.innerHTML = \`
        <div class="rounded-xl border border-gray-800 bg-gray-900 p-4">
          <div class="text-sm font-medium mb-3">事件时间线</div>
          <div class="space-y-3">
            \${items.map(item => {
              const rawR2Key = escapeHtml(item.rawR2Key || '');
              const createdAt = new Date(item.createdAt || Date.now()).toLocaleString();

              return \`
                <div class="rounded-lg border border-gray-800 bg-gray-950 px-3 py-3" data-timeline-item>
                  <div class="flex items-center justify-between gap-3 flex-wrap">
                    <div class="flex items-center gap-2 flex-wrap">
                      \${getStatusBadge(item.status)}
                      <span class="text-xs muted">\${escapeHtml(createdAt)}</span>
                      <span class="text-xs muted">provider: \${escapeHtml(item.provider || 'unknown')}</span>
                    </div>
                    \${rawR2Key ? \`
                      <button class="timeline-raw-btn btn px-3 py-1.5 bg-gray-800 hover:bg-gray-700 text-xs text-white" data-raw-key="\${rawR2Key}">
                        查看原始
                      </button>
                    \` : ''}
                  </div>

                  \${item.reason ? \`<div class="text-xs text-red-200 mt-2 whitespace-pre-wrap">\${escapeHtml(item.reason)}</div>\` : ''}

                  <div class="timeline-raw-wrap hidden mt-3" data-role="timeline-raw-wrap"></div>
                </div>
              \`;
            }).join('')}
          </div>
        </div>
      \`;

      container.querySelectorAll('.timeline-raw-btn').forEach(btn => {
        btn.addEventListener('click', async () => {
          const timelineItem = btn.closest('[data-timeline-item]');
          if (!timelineItem) return;
          const wrap = timelineItem.querySelector('[data-role="timeline-raw-wrap"]');
          if (!wrap) return;

          const rawKey = btn.getAttribute('data-raw-key');

          if (!wrap.classList.contains('hidden') && wrap.dataset.loaded === '1') {
            wrap.classList.add('hidden');
            return;
          }

          wrap.classList.remove('hidden');
          wrap.innerHTML = '<div class="rounded-xl border border-gray-800 bg-gray-900 p-3 text-sm muted">加载原始内容中...</div>';

          try {
            const raw = await fetchRawObject(rawKey);
            renderRawContent(wrap, raw, rawKey);
          } catch (error) {
            wrap.innerHTML = '<div class="rounded-xl border border-red-900 bg-red-950/40 p-3 text-sm text-red-200">原始内容加载失败：' + escapeHtml(error.message) + '</div>';
          }
        });
      });
    }
    
    function cssEscapeAttr(value) {
      return String(value || '').replaceAll('"', '\\"');
    }

    async function fetchRawObject(key) {
      const url = '/admin/raw?key=' + encodeURIComponent(key) + '&secret=' + encodeURIComponent(secret);
      const response = await fetch(url);

      const text = await response.text();
      if (!response.ok) {
        throw new Error(text || '原始内容读取失败');
      }

      return text;
    }
    
    function renderRawContent(container, raw, rawKey) {
      container.dataset.loaded = '1';

      let pretty = raw;
      try {
        const obj = JSON.parse(raw);
        pretty = JSON.stringify(obj, null, 2);
      } catch {
        // JSON 解析失败时显示原始内容
        pretty = raw;
      }

      container.innerHTML = \`
        <div class="rounded-xl border border-gray-800 bg-gray-900 p-4">
          <div class="flex items-center justify-between gap-3 mb-3">
            <div>
              <div class="text-sm font-medium">原始内容</div>
              <div class="text-xs muted break-all mt-1">R2 Key：\${escapeHtml(rawKey)}</div>
            </div>
            <button class="copy-raw-btn btn px-3 py-2 bg-gray-800 hover:bg-gray-700 text-sm text-white">复制内容</button>
          </div>
          <pre class="rounded-xl bg-gray-950 border border-gray-800 p-3 text-xs whitespace-pre-wrap overflow-auto max-h-96">\${escapeHtml(pretty)}</pre>
        </div>
      \`;

      const copyBtn = container.querySelector('.copy-raw-btn');
      if (copyBtn) {
        copyBtn.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(pretty);
            showPageMessage('success', '原始内容已复制');
          } catch {
            showPageMessage('error', '复制失败');
          }
        });
      }
    }
    
    function renderEventsPagination() {
      const el = document.getElementById('events-pagination');
      const totalPages = Math.max(Math.ceil(state.events.total / state.events.limit), 1);

      el.innerHTML = \`
        <div class="text-sm muted">共 \${state.events.total} 条，当前第 \${state.events.page} / \${totalPages} 页</div>
        <div class="flex gap-2">
          <button id="events-prev-page" class="btn px-3 py-2 bg-gray-800 hover:bg-gray-700 text-white" \${state.events.page <= 1 ? 'disabled' : ''}>上一页</button>
          <button id="events-next-page" class="btn px-3 py-2 bg-gray-800 hover:bg-gray-700 text-white" \${state.events.page >= totalPages ? 'disabled' : ''}>下一页</button>
        </div>
      \`;

      document.getElementById('events-prev-page')?.addEventListener('click', async () => {
        if (state.events.page > 1) {
          state.events.page -= 1;
          await loadEvents();
        }
      });

      document.getElementById('events-next-page')?.addEventListener('click', async () => {
        if (state.events.page < totalPages) {
          state.events.page += 1;
          await loadEvents();
        }
      });
    }

    function renderDlqPagination() {
      const el = document.getElementById('dlq-pagination');
      const totalPages = Math.max(Math.ceil(state.dlq.total / state.dlq.limit), 1);

      el.innerHTML = \`
        <div class="text-sm muted">共 \${state.dlq.total} 条，当前第 \${state.dlq.page} / \${totalPages} 页</div>
        <div class="flex gap-2">
          <button id="dlq-prev-page" class="btn px-3 py-2 bg-gray-800 hover:bg-gray-700 text-white" \${state.dlq.page <= 1 ? 'disabled' : ''}>上一页</button>
          <button id="dlq-next-page" class="btn px-3 py-2 bg-gray-800 hover:bg-gray-700 text-white" \${state.dlq.page >= totalPages ? 'disabled' : ''}>下一页</button>
        </div>
      \`;

      document.getElementById('dlq-prev-page')?.addEventListener('click', async () => {
        if (state.dlq.page > 1) {
          state.dlq.page -= 1;
          await loadDlq();
        }
      });

      document.getElementById('dlq-next-page')?.addEventListener('click', async () => {
        if (state.dlq.page < totalPages) {
          state.dlq.page += 1;
          await loadDlq();
        }
      });
    }
    
    async function sendTestUserLog() {
      const button = document.getElementById('send-test-user-log-btn');
      const resultEl = document.getElementById('test-user-log-result');

      const level = document.getElementById('test-user-log-level').value.trim();
      const type = document.getElementById('test-user-log-type').value.trim();
      const message = document.getElementById('test-user-log-message').value.trim();
      const metaText = document.getElementById('test-user-log-meta').value.trim();

      let meta = {};
      if (metaText) {
        try {
          meta = JSON.parse(metaText);
        } catch {
          resultEl.textContent = '测试 Meta 不是合法 JSON';
          showPageMessage('error', '测试 Meta 不是合法 JSON');
          return;
        }
      }

      setButtonLoading(button, true, '发送中...', '发送测试用户日志');
      resultEl.textContent = '正在发送测试用户日志...';

      try {
        const data = await api('/admin/user-logs/test', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            level,
            type,
            message,
            meta
          })
        });

        resultEl.textContent = JSON.stringify(data, null, 2);
        showPageMessage('success', '测试用户日志已触发，请检查 webhook / 邮件或等待汇总发送');
      } catch (error) {
        resultEl.textContent = '测试用户日志发送失败：' + error.message;
        showPageMessage('error', '测试用户日志发送失败：' + error.message);
      } finally {
        setButtonLoading(button, false, '发送中...', '发送测试用户日志');
      }
    }
    
    document.getElementById('reload-btn').addEventListener('click', async () => {
      try {
        await loadAll();
        showPageMessage('success', '数据已刷新');
      } catch (error) {
        showPageMessage('error', '刷新失败：' + error.message);
      }
    });

    document.getElementById('reload-config-btn').addEventListener('click', async () => {
      try {
        await loadAll();
        showPageMessage('success', '配置已重新拉取');
      } catch (error) {
        showPageMessage('error', '拉取配置失败：' + error.message);
      }
    });
    
    document.getElementById('reload-events-btn').addEventListener('click', async () => {
      try {
        await loadEvents();
        showPageMessage('success', '投递事件已刷新');
      } catch (error) {
        showPageMessage('error', '投递事件刷新失败：' + error.message);
      }
    });

    document.getElementById('reload-dlq-btn').addEventListener('click', async () => {
      try {
        await loadDlq();
        showPageMessage('success', 'DLQ 已刷新');
      } catch (error) {
        showPageMessage('error', 'DLQ 刷新失败：' + error.message);
      }
    });
    
    document.getElementById('reload-dashboard-btn').addEventListener('click', async () => {
      try {
        await loadDashboard();
        showPageMessage('success', '看板已刷新');
      } catch (error) {
        showPageMessage('error', '看板刷新失败：' + error.message);
      }
    });
    
    document.getElementById('reload-alerts-btn').addEventListener('click', async () => {
      try {
        await loadAlerts();
        showPageMessage('success', '告警记录已刷新');
      } catch (error) {
        showPageMessage('error', '告警刷新失败：' + error.message);
      }
    });
    
    document.getElementById('reload-incidents-btn').addEventListener('click', async () => {
      try {
        await loadIncidents();
        showPageMessage('success', '告警生命周期已刷新');
      } catch (error) {
        showPageMessage('error', '告警生命周期刷新失败：' + error.message);
      }
    });
    
    document.getElementById('send-test-alert-btn').addEventListener('click', sendTestAlert);
    document.getElementById('send-test-user-log-btn').addEventListener('click', sendTestUserLog);
    
    document.getElementById('apply-events-filter-btn').addEventListener('click', async () => {
      state.events.page = 1;
      state.events.filters.to = document.getElementById('events-filter-to').value.trim();
      state.events.filters.requestId = document.getElementById('events-filter-request-id').value.trim();
      state.events.filters.status = document.getElementById('events-filter-status').value.trim();
      state.events.filters.provider = document.getElementById('events-filter-provider').value.trim();

      try {
        await loadEvents();
        showPageMessage('success', '事件筛选已应用');
      } catch (error) {
        showPageMessage('error', '事件筛选失败：' + error.message);
      }
    });

    document.getElementById('reset-events-filter-btn').addEventListener('click', async () => {
      state.events.page = 1;
      state.events.filters = { to: '', requestId: '', status: '', provider: '' };

      document.getElementById('events-filter-to').value = '';
      document.getElementById('events-filter-request-id').value = '';
      document.getElementById('events-filter-status').value = '';
      document.getElementById('events-filter-provider').value = '';

      try {
        await loadEvents();
        showPageMessage('success', '事件筛选已重置');
      } catch (error) {
        showPageMessage('error', '事件重置失败：' + error.message);
      }
    });

    document.getElementById('apply-dlq-filter-btn').addEventListener('click', async () => {
      state.dlq.page = 1;
      state.dlq.filters.to = document.getElementById('dlq-filter-to').value.trim();
      state.dlq.filters.requestId = document.getElementById('dlq-filter-request-id').value.trim();
      state.dlq.filters.reason = document.getElementById('dlq-filter-reason').value.trim();

      try {
        await loadDlq();
        showPageMessage('success', 'DLQ 筛选已应用');
      } catch (error) {
        showPageMessage('error', 'DLQ 筛选失败：' + error.message);
      }
    });

    document.getElementById('reset-dlq-filter-btn').addEventListener('click', async () => {
      state.dlq.page = 1;
      state.dlq.filters = { to: '', requestId: '', reason: '' };

      document.getElementById('dlq-filter-to').value = '';
      document.getElementById('dlq-filter-request-id').value = '';
      document.getElementById('dlq-filter-reason').value = '';

      try {
        await loadDlq();
        showPageMessage('success', 'DLQ 筛选已重置');
      } catch (error) {
        showPageMessage('error', 'DLQ 重置失败：' + error.message);
      }
    });

    document.getElementById('save-config-btn').addEventListener('click', saveAllConfig);
    document.getElementById('add-smtp-btn').addEventListener('click', showSmtpForm);
    document.getElementById('cancel-smtp-btn').addEventListener('click', hideSmtpForm);
    document.getElementById('save-smtp-btn').addEventListener('click', addSmtpToState);
    document.getElementById('test-form').addEventListener('submit', testSendEmail);

    document.getElementById('test-body').value = '<h1>Hello</h1><p>This is a test email from worker admin panel.</p>';

    loadAll().catch(error => {
      showPageMessage('error', '初始化失败：' + error.message);
      document.getElementById('config-status').textContent = '加载失败';
    });
  </script>
</body>
</html>`;

  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8'
    }
  });
}
