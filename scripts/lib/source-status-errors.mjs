const NETWORK_CODES = new Set([
  'ENOTFOUND', 'EAI_AGAIN', 'ECONNRESET', 'ECONNREFUSED', 'ENETUNREACH', 'EHOSTUNREACH',
  'ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT', 'UND_ERR_SOCKET',
  'ERR_TLS_CERT_ALTNAME_INVALID', 'CERT_HAS_EXPIRED', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'SELF_SIGNED_CERT_IN_CHAIN',
])

const KNOWN_ERRORS = [
  ['音源未返回播放地址', '音源未返回播放地址'],
  ['音源未声明任何平台', '音源未声明任何平台'],
  ['音源未注册 request 处理器', '音源未注册 request 处理器'],
  ['音源自检返回 status=false', '音源自检未通过'],
  ['音源自检未通过', '音源自检未通过'],
  ['拉流返回非音频内容', '拉流返回非音频内容'],
  ['拉流响应为空', '拉流响应为空'],
  ['播放地址不是 HTTP(S) URL', '播放地址不是有效的 HTTP(S) 地址'],
  ['播放地址不是有效的 HTTP(S) 地址', '播放地址不是有效的 HTTP(S) 地址'],
  ['返回内容为空', '响应内容为空'],
  ['响应内容为空', '响应内容为空'],
]

function networkErrorCode(error) {
  const text = (typeof error === 'string' ? error : typeof error?.message === 'string' ? error.message : '').slice(0, 2048)
  return [error?.cause?.code, error?.code, ...(text.match(/\b[A-Z][A-Z0-9_]+\b/g) || [])]
    .find(candidate => NETWORK_CODES.has(candidate))
}

export function isNetworkSourceError(error) {
  return networkErrorCode(error) !== undefined
}

// 公开诊断只由固定文案和允许的状态码组成，从不拼接脚本、网络库或上游的原始错误。
export function publicSourceError(error, stage = '音源检测') {
  const text = (typeof error === 'string' ? error : typeof error?.message === 'string' ? error.message : '').slice(0, 2048)
  for (const phase of ['在线音源下载', '读取音源文件', '初始化', '取流检测', '拉流']) {
    if (text.startsWith(phase)) { stage = phase; break }
  }
  const http = /\bHTTP(?:\s+|[：:]+\s*)([1-5]\d{2})\b/i.exec(text)
  if (http) return `${stage}失败：HTTP ${http[1]}`
  const code = networkErrorCode(error)
  if (code) return `${stage}网络失败：${code}`
  if (error?.name === 'AbortError' || error?.name === 'TimeoutError' || /超时|\btime\s?out(?:error)?\b|\btimed out\b/i.test(text)) return `${stage}超时`
  const known = KNOWN_ERRORS.find(([prefix]) => text.startsWith(prefix))
  return known?.[1] || `${stage}失败`
}

export function sanitizeSourceStatusPayload(payload) {
  return { ...payload, sources: payload.sources.map(sanitizeSourceStatus) }
}

export function sanitizeSourceStatus(record) {
  return {
    ...record,
    ...(record.initError ? { initError: publicSourceError(record.initError, '初始化') } : {}),
    ...(Array.isArray(record.platforms) ? {
      platforms: record.platforms.map(platform => ({
        ...platform,
        ...(platform.error ? { error: publicSourceError(platform.error, '取流检测') } : {}),
        // 兼容已有 JSON 消费者，但不再发布不受信任的播放端点（包括子域和路径）。
        ...('urlHost' in platform ? { urlHost: null } : {}),
      })),
    } : {}),
  }
}
