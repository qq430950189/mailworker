@echo off
REM Cloudflare Worker 邮件发送平台 - 快速部署脚本 (Windows)
REM 使用方法: deploy.bat

echo 🚀 开始部署 Cloudflare Worker 邮件发送平台...
echo.

REM 检查是否安装了 wrangler
where wrangler >nul 2>&1
if %errorlevel% neq 0 (
    echo ❌ 未找到 wrangler，正在安装...
    npm install -g wrangler
)

REM 检查是否登录
echo 📋 检查 Cloudflare 登录状态...
wrangler whoami
if %errorlevel% neq 0 (
    wrangler login
)

echo.
echo 📦 安装项目依赖...
call npm install

echo.
echo 🔧 创建 Cloudflare 资源...
echo.

REM 创建 KV namespaces
echo 1️⃣  创建 KV namespaces...
wrangler kv:namespace create EMAIL_KV
wrangler kv:namespace create MAIL_META_KV
echo ✅ KV namespaces 检查完成

echo.

REM 创建 D1 数据库
echo 2️⃣  创建 D1 数据库...
wrangler d1 create mail_worker_db
echo.
echo    初始化数据库表结构...
wrangler d1 execute mail_worker_db --file=./D1schema.sql
echo ✅ D1 数据库检查完成

echo.

REM 创建 R2 存储桶
echo 3️⃣  创建 R2 存储桶...
wrangler r2 bucket create mail-worker-raw
echo ✅ R2 存储桶检查完成

echo.

REM 创建队列
echo 4️⃣  创建队列...
wrangler queues create mail-send-queue
wrangler queues create mail-send-dlq
echo ✅ 队列检查完成

echo.
echo ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
echo.
echo 📝 接下来需要手动配置：
echo.
echo 1. 更新 wrangler.toml 文件，填入上面创建的资源 ID
echo.
echo 2. 配置必需的 Secrets：
echo    wrangler secret put ADMIN_SECRET
echo    wrangler secret put SEND_API_KEY
echo.
echo 3. 配置可选的 Secrets（根据需要）：
echo    wrangler secret put RESEND_API_KEY
echo    wrangler secret put RESEND_FROM_EMAIL
echo.
echo 4. 部署 Worker：
echo    wrangler deploy
echo.
echo 📖 详细说明请查看 DEPLOYMENT.md 文件
echo.
echo ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
pause
