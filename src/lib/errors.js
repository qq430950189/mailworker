/**
 * HTTP 错误类
 * 
 * 遵循 Cloudflare Workers 最佳实践，使用标准 Error 子类
 * 参考: https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Error
 */
class HttpError extends Error {
  /**
   * @param {number} status - HTTP 状态码
   * @param {string} code - 应用错误代码
   * @param {string} message - 错误消息
   * @param {string} [detail=''] - 详细错误信息
   */
  constructor(status, code, message, detail = '') {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.detail = detail;
    
    // 保持正确的原型链（用于 instanceof 检查）
    Object.setPrototypeOf(this, HttpError.prototype);
    
    // 捕获堆栈跟踪
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, HttpError);
    }
  }

  /**
   * 转换为 JSON 格式（用于响应）
   */
  toJSON() {
    return {
      success: false,
      error: this.code,
      message: this.message,
      detail: this.detail
    };
  }
}

/**
 * 快捷创建 HTTP 错误
 * 
 * @param {number} status - HTTP 状态码
 * @param {string} code - 应用错误代码
 * @param {string} message - 错误消息
 * @param {string} [detail=''] - 详细错误信息
 * @returns {HttpError}
 */
export function httpError(status, code, message, detail = '') {
  return new HttpError(status, code, message, detail);
}

/**
 * 预定义错误工厂方法
 */
export const Errors = {
  badRequest: (message = '请求参数错误', detail = '') => 
    new HttpError(400, 'bad_request', message, detail),
  
  unauthorized: (message = '未授权', detail = '') => 
    new HttpError(401, 'unauthorized', message, detail),
  
  forbidden: (message = '禁止访问', detail = '') => 
    new HttpError(403, 'forbidden', message, detail),
  
  notFound: (message = '资源不存在', detail = '') => 
    new HttpError(404, 'not_found', message, detail),
  
  conflict: (message = '资源冲突', detail = '') => 
    new HttpError(409, 'conflict', message, detail),
  
  tooManyRequests: (message = '请求过于频繁', detail = '') => 
    new HttpError(429, 'too_many_requests', message, detail),
  
  internalError: (message = '服务内部错误', detail = '') => 
    new HttpError(500, 'internal_error', message, detail),
  
  badGateway: (message = '上游服务错误', detail = '') => 
    new HttpError(502, 'bad_gateway', message, detail),
  
  serviceUnavailable: (message = '服务暂时不可用', detail = '') => 
    new HttpError(503, 'service_unavailable', message, detail),
  
  gatewayTimeout: (message = '上游服务超时', detail = '') => 
    new HttpError(504, 'gateway_timeout', message, detail)
};

// 导出错误类供外部使用
export { HttpError };

/**
 * 判断是否为 HTTP 错误
 * @param {any} error 
 * @returns {boolean}
 */
export function isHttpError(error) {
  return error instanceof HttpError;
}

/**
 * 从未知错误中提取错误信息
 * @param {unknown} error 
 * @returns {{ status: number, code: string, message: string, detail: string }}
 */
export function extractErrorInfo(error) {
  if (error instanceof HttpError) {
    return {
      status: error.status,
      code: error.code,
      message: error.message,
      detail: error.detail
    };
  }
  
  if (error instanceof Error) {
    return {
      status: 500,
      code: 'internal_error',
      message: error.message,
      detail: error.stack || ''
    };
  }
  
  return {
    status: 500,
    code: 'unknown_error',
    message: String(error),
    detail: ''
  };
}