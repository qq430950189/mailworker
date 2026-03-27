#!/bin/bash

# Cloudflare Worker 邮件发送平台 - 快速部署脚本
# 使用方法: ./deploy.sh

set -e

echo "🚀 开始部署 Cloudflare Worker 邮件发送平台..."
echo ""

# 检查是否安装了 wrangler
if ! command -v wrangler &> /dev/null; then
    echo "❌ 未找到 wrangler，正在安装..."
    npm install -g wrangler
fi

# 检查是否登录
echo "📋 检查 Cloudflare 登录状态..."
wrangler whoami || wrangler login

echo ""
echo "📦 安装项目依赖..."
npm install

echo ""
echo "🔧 创建 Cloudflare 资源..."
echo ""

# 创建 KV namespaces
echo "1️⃣  创建 KV namespaces..."
EMAIL_KV_ID=$(wrangler kv:namespace create EMAIL_KV 2>&1 | grep -oP 'id = "\K[^"]+' || echo "")
if [ -z "$EMAIL_KV_ID" ]; then
    echo "⚠️  EMAIL_KV 可能已存在，请手动检查"
else
    echo "✅ EMAIL_KV 创建成功: $EMAIL_KV_ID"
fi

META_KV_ID=$(wrangler kv:namespace create MAIL_META_KV 2>&1 | grep -oP 'id = "\K[^"]+' || echo "")
if [ -z "$META_KV_ID" ]; then
    echo "⚠️  MAIL_META_KV 可能已存在，请手动检查"
else
    echo "✅ MAIL_META_KV 创建成功: $META_KV_ID"
fi

echo ""

# 创建 D1 数据库
echo "2️⃣  创建 D1 数据库..."
D1_OUTPUT=$(wrangler d1 create mail_worker_db 2>&1)
D1_ID=$(echo "$D1_OUTPUT" | grep -oP 'database_id = "\K[^"]+' || echo "")

if [ -z "$D1_ID" ]; then
    echo "⚠️  D1 数据库可能已存在，请手动检查"
    # 尝试获取现有数据库 ID
    D1_ID=$(wrangler d1 list | grep mail_worker_db | awk '{print $1}' || echo "")
else
    echo "✅ D1 数据库创建成功: $D1_ID"
fi

# 初始化数据库
echo "   初始化数据库表结构..."
wrangler d1 execute mail_worker_db --file=./D1schema.sql || echo "⚠️  数据库初始化可能已存在"

echo ""

# 创建 R2 存储桶
echo "3️⃣  创建 R2 存储桶..."
wrangler r2 bucket create mail-worker-raw 2>&1 || echo "⚠️  R2 存储桶可能已存在"
echo "✅ R2 存储桶检查完成"

echo ""

# 创建队列
echo "4️⃣  创建队列..."
wrangler queues create mail-send-queue 2>&1 || echo "⚠️  队列 mail-send-queue 可能已存在"
wrangler queues create mail-send-dlq 2>&1 || echo "⚠️  队列 mail-send-dlq 可能已存在"
echo "✅ 队列检查完成"

echo ""
echo "📝 接下来需要手动配置："
echo ""
echo "1. 更新 wrangler.toml 文件，填入资源 ID："
echo "   - EMAIL_KV ID: $EMAIL_KV_ID"
echo "   - MAIL_META_KV ID: $META_KV_ID"
echo "   - D1 database_id: $D1_ID"
echo ""
echo "2. 配置必需的 Secrets："
echo "   wrangler secret put ADMIN_SECRET"
echo "   wrangler secret put SEND_API_KEY"
echo ""
echo "3. 配置可选的 Secrets（根据需要）："
echo "   wrangler secret put RESEND_API_KEY"
echo "   wrangler secret put RESEND_FROM_EMAIL"
echo ""
echo "4. 部署 Worker："
echo "   wrangler deploy"
echo ""
echo "📖 详细说明请查看 DEPLOYMENT.md 文件"
echo ""
