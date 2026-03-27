/**
 * 响应工具函数
 * 
 * 遵循 Cloudflare Workers 最佳实践
 * 参考: https://developers.cloudflare.com/workers/runtime-apis/response/
 */

/**
 * 默认安全响应头
 * 
 * 这些头提供了基本的安全保护，符合 OWASP 推荐
 */
const DEFAULT_SECURITY_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  // 防止 MIME 类型嗅探
  'X-Content-Type-Options': 'nosniff',
  // 防止点击劫持
  'X-Frame-Options': 'DENY',
  // XSS 保护
  'X-XSS-Protection': '1; mode=block',
  // 引用策略
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  // 权限策略
  'Permissions-Policy': 'accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()'
};

/**
 * 开发环境额外头
 */
const DEVELOPMENT_HEADERS = {
  'Cache-Control': 'no-store'
};

/**
 * 生产环境额外头
 */
const PRODUCTION_HEADERS = {
  'Cache-Control': 'no-store',
  // 生产环境启用 HSTS
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload'
};

/**
 * 创建 JSON 响应
 * 
 * @param {Object} data - 响应数据
 * @param {number} [status=200] - HTTP 状态码
 * @param {Object} [options={}] - 额外选项
 * @param {Object} [options.headers={}] - 额外响应头
 * @param {string} [options.env='production'] - 环境标识
 * @returns {Response}
 */
export function json(data, status = 200, options = {}) {
  const { headers = {}, env = 'production' } = options;
  
  // 合并响应头
  const responseHeaders = {
    ...DEFAULT_SECURITY_HEADERS,
    ...(env === 'development' ? DEVELOPMENT_HEADERS : PRODUCTION_HEADERS),
    ...headers
  };
  
  return new Response(JSON.stringify(data), {
    status,
    headers: responseHeaders
  });
}

/**
 * 创建成功响应
 * 
 * @param {Object} data - 响应数据
 * @param {string} [requestId=''] - 请求 ID
 * @returns {Response}
 */
export function success(data, requestId = '') {
  return json({
    success: true,
    requestId,
    ...data
  });
}

/**
 * 创建错误响应
 * 
 * @param {number} status - HTTP 状态码
 * @param {string} code - 错误代码
 * @param {string} message - 错误消息
 * @param {string} [requestId=''] - 请求 ID
 * @param {string} [detail=''] - 详细错误信息
 * @returns {Response}
 */
export function error(status, code, message, requestId = '', detail = '') {
  return json({
    success: false,
    requestId,
    error: code,
    message,
    detail
  }, status);
}

/**
 * 创建分页响应
 * 
 * @param {Array} items - 数据项
 * @param {number} total - 总数
 * @param {number} limit - 每页限制
 * @param {number} offset - 偏移量
 * @param {string} [requestId=''] - 请求 ID
 * @returns {Response}
 */
export function paginated(items, total, limit, offset, requestId = '') {
  return json({
    success: true,
    requestId,
    items,
    pagination: {
      total,
      limit,
      offset,
      hasMore: offset + items.length < total
    }
  });
}

/**
 * 创建 HTML 响应
 * 
 * @param {string} html - HTML 内容
 * @param {number} [status=200] - HTTP 状态码
 * @returns {Response}
 */
export function html(htmlContent, status = 200) {
  return new Response(htmlContent, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY'
    }
  });
}

/**
 * 创建重定向响应
 * 
 * @param {string} url - 目标 URL
 * @param {number} [status=302] - 状态码（302 临时重定向，301 永久重定向）
 * @returns {Response}
 */
export function redirect(url, status = 302) {
  return new Response(null, {
    status,
    headers: {
      'Location': url
    }
  });
}

/**
 * 创建空响应（No Content）
 * 
 * @returns {Response}
 */
export function noContent() {
  return new Response(null, {
    status: 204,
    headers: DEFAULT_SECURITY_HEADERS
  });
}

/**
 * 添加 CORS 头到响应
 * 
 * 安全提示：
 * - 不要使用 origin='*' 作为默认值，这会允许任意源访问 API
 * - 建议从配置中读取允许的源列表，或使用请求头中的 Origin 进行验证
 * 
 * @param {Response} response - 原始响应
 * @param {Object} [options={}] - CORS 选项
 * @param {string|string[]} [options.allowedOrigins=[]] - 允许的源列表，必须显式指定
 * @param {string} [options.requestOrigin=''] - 请求头中的 Origin，用于动态验证
 * @param {string} [options.methods='GET, POST, PUT, DELETE, OPTIONS'] - 允许的方法
 * @param {string} [options.headers='Content-Type, Authorization, X-Api-Key'] - 允许的头
 * @returns {Response}
 */
export function withCors(response, options = {}) {
  const {
    allowedOrigins = [],
    requestOrigin = '',
    methods = 'GET, POST, PUT, DELETE, OPTIONS',
    headers = 'Content-Type, Authorization, X-Api-Key'
  } = options;
  
  // 确定允许的源
  let origin = '';
  
  if (Array.isArray(allowedOrigins) && allowedOrigins.length > 0) {
    // 如果提供了允许的源列表，检查请求源是否在列表中
    if (requestOrigin && allowedOrigins.includes(requestOrigin)) {
      origin = requestOrigin;
    } else if (allowedOrigins.length === 1) {
      // 如果只有一个允许的源，直接使用
      origin = allowedOrigins[0];
    }
    // 否则不设置 CORS 头（拒绝跨域请求）
  }
  
  // 创建新的响应
  const newResponse = new Response(response.body, response);
  
  // 只有当源确定时才设置 CORS 头
  if (origin) {
    newResponse.headers.set('Access-Control-Allow-Origin', origin);
    newResponse.headers.set('Access-Control-Allow-Methods', methods);
    newResponse.headers.set('Access-Control-Allow-Headers', headers);
  }
  
  return newResponse;
}

/**
 * 处理 CORS 预检请求
 * 
 * @param {Request} request - 请求对象
 * @param {Object} [options={}] - CORS 选项
 * @param {string|string[]} [options.allowedOrigins=[]] - 允许的源列表
 * @param {string} [options.methods='GET, POST, PUT, DELETE, OPTIONS'] - 允许的方法
 * @param {string} [options.headers='Content-Type, Authorization, X-Api-Key'] - 允许的头
 * @param {string} [options.maxAge='86400'] - 预检缓存时间
 * @returns {Response}
 */
export function handleCorsPreflight(request, options = {}) {
  const {
    allowedOrigins = [],
    methods = 'GET, POST, PUT, DELETE, OPTIONS',
    headers = 'Content-Type, Authorization, X-Api-Key',
    maxAge = '86400'
  } = options;
  
  const requestOrigin = request.headers.get('Origin') || '';
  
  // 确定允许的源
  let origin = '';
  
  if (Array.isArray(allowedOrigins) && allowedOrigins.length > 0) {
    if (requestOrigin && allowedOrigins.includes(requestOrigin)) {
      origin = requestOrigin;
    } else if (allowedOrigins.length === 1) {
      origin = allowedOrigins[0];
    }
  }
  
  // 如果不允许该源，返回 403
  if (!origin) {
    return new Response(null, { status: 403 });
  }
  
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': methods,
      'Access-Control-Allow-Headers': headers,
      'Access-Control-Max-Age': maxAge
    }
  });
}