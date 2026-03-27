export function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim());
}

export function getToday() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * 生成唯一 ID
 * 
 * @param {string} prefix - ID 前缀（可选）
 * @returns {string} 唯一标识符
 */
export function generateId(prefix = '') {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 10);
  return prefix ? `${prefix}_${timestamp}${random}` : `${timestamp}${random}`;
}

/**
 * 从 HTML 中提取纯文本
 * 用于确保邮件同时有 text/plain 和 text/html 版本
 * 
 * @param {string} html - HTML 内容
 * @returns {string} 纯文本内容
 */
export function htmlToText(html) {
  if (!html || typeof html !== 'string') {
    return '';
  }

  let text = html;

  // 移除 style 和 script 标签及其内容
  text = text.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '');
  text = text.replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '');

  // 处理常见块级元素，添加换行
  text = text.replace(/<\/p>/gi, '\n\n');
  text = text.replace(/<br\s*\/?>/gi, '\n');
  text = text.replace(/<\/div>/gi, '\n');
  text = text.replace(/<\/h[1-6]>/gi, '\n\n');
  text = text.replace(/<li[^>]*>/gi, '• ');
  text = text.replace(/<\/li>/gi, '\n');
  text = text.replace(/<\/ul>/gi, '\n');
  text = text.replace(/<\/ol>/gi, '\n');
  text = text.replace(/<\/tr>/gi, '\n');
  text = text.replace(/<\/td>/gi, ' | ');
  text = text.replace(/<\/th>/gi, ' | ');

  // 处理链接，保留文本和 URL
  text = text.replace(/<a[^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/gi, '$2 [$1]');

  // 移除所有剩余的 HTML 标签
  text = text.replace(/<[^>]+>/g, '');

  // 解码常见 HTML 实体
  text = text
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'");

  // 清理多余空白
  text = text
    .replace(/[ \t]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n');

  // 移除首尾空白
  text = text.trim();

  return text;
}

/**
 * 验证邮件内容是否安全（垃圾邮件风险检查）
 * 
 * @param {Object} email - 邮件对象 { subject, body }
 * @returns {Object} { safe: boolean, warnings: string[], riskLevel: 'low'|'medium'|'high' }
 */
export function checkEmailContentRisk(email) {
  const warnings = [];
  let riskLevel = 'low';

  if (!email || typeof email !== 'object') {
    return { safe: false, warnings: ['无效的邮件对象'], riskLevel: 'high' };
  }

  const { subject, body } = email;

  // 检查主题
  if (subject) {
    // 营销词检测
    const marketingWords = ['恭喜', '获奖', '免费', '优惠', '促销', '立即', '马上', '限时', '点击', '抢购'];
    const foundMarketing = marketingWords.filter(word => subject.includes(word));
    if (foundMarketing.length >= 2) {
      warnings.push(`主题包含营销词汇: ${foundMarketing.join(', ')}`);
      riskLevel = 'medium';
    }

    // 全大写检测
    const upperRatio = (subject.match(/[A-Z]/g) || []).length / subject.length;
    if (upperRatio > 0.7 && subject.length > 10) {
      warnings.push('主题包含过多大写字母');
      riskLevel = 'medium';
    }

    // 感叹号过多
    const exclamationCount = (subject.match(/!/g) || []).length;
    if (exclamationCount >= 2) {
      warnings.push('主题包含过多感叹号');
      riskLevel = 'medium';
    }
  }

  // 检查正文
  if (body) {
    // 检测是否只有 HTML 没有 text
    const hasHtml = /<[a-z][^>]*>/i.test(body);
    const hasText = !hasHtml || body.replace(/<[^>]+>/g, '').trim().length > 50;
    
    if (hasHtml && !hasText) {
      warnings.push('邮件仅有 HTML 内容，建议添加纯文本版本');
      riskLevel = 'medium';
    }

    // 检测大量链接
    const linkCount = (body.match(/https?:\/\//g) || []).length;
    if (linkCount > 5) {
      warnings.push(`邮件包含过多链接 (${linkCount} 个)`);
      riskLevel = linkCount > 10 ? 'high' : 'medium';
    }

    // 检测图片过多
    const imgCount = (body.match(/<img/gi) || []).length;
    if (imgCount > 3) {
      warnings.push(`邮件包含过多图片 (${imgCount} 个)`);
      riskLevel = imgCount > 5 ? 'high' : 'medium';
    }
  }

  return {
    safe: riskLevel !== 'high',
    warnings,
    riskLevel
  };
}

/**
 * 根据邮件类型确定风险分类
 * 
 * @param {Object} email - 邮件对象
 * @param {Object} meta - 邮件元数据
 * @returns {Object} 分类结果
 */
export function classifyEmailRisk(email, meta = {}) {
  // 邮件类型分类
  const emailTypes = {
    verification: { riskWeight: 0.5, description: '验证码邮件' },
    notification: { riskWeight: 0.7, description: '系统通知' },
    alert: { riskWeight: 0.6, description: '告警邮件' },
    digest: { riskWeight: 0.8, description: '周期摘要' },
    transactional: { riskWeight: 0.7, description: '事务邮件' },
    marketing: { riskWeight: 1.5, description: '营销邮件' }
  };

  // 根据元数据判断类型
  let emailType = 'transactional';
  if (meta.type) {
    emailType = meta.type;
  } else if (meta.source === 'alert') {
    emailType = 'alert';
  } else if (meta.source === 'verification' || email.subject?.includes('验证')) {
    emailType = 'verification';
  } else if (meta.source === 'digest') {
    emailType = 'digest';
  }

  const typeConfig = emailTypes[emailType] || emailTypes.transactional;

  // 内容风险检查
  const contentRisk = checkEmailContentRisk(email);

  // 综合风险评分
  let riskScore = contentRisk.riskLevel === 'high' ? 80 :
                  contentRisk.riskLevel === 'medium' ? 50 : 20;
  riskScore *= typeConfig.riskWeight;

  // 确定最终风险等级
  let finalRiskLevel = 'low';
  if (riskScore >= 70) finalRiskLevel = 'high';
  else if (riskScore >= 40) finalRiskLevel = 'medium';

  return {
    type: emailType,
    typeDescription: typeConfig.description,
    riskLevel: finalRiskLevel,
    riskScore: Math.round(riskScore),
    warnings: contentRisk.warnings,
    recommendation: finalRiskLevel === 'high' ? '建议审核后再发送' :
                    finalRiskLevel === 'medium' ? '建议优化内容' : '可以发送'
  };
}

export function minuteBucket(ts) {
  return Math.floor(ts / 60000);
}

export function tenMinuteBucket(ts) {
  return Math.floor(ts / 600000);
}

export function hourBucket(ts) {
  return Math.floor(ts / 3600000);
}

export function dayBucket(ts) {
  return new Date(ts).toISOString().slice(0, 10);
}

export async function sha256Hex(input) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(String(input))
  );
  return [...new Uint8Array(digest)]
    .map(x => x.toString(16).padStart(2, '0'))
    .join('');
}

export async function safeReadText(response) {
  try {
    return await response.text();
  } catch {
    return '';
  }
}
