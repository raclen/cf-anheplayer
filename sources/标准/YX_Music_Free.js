/**
 * @name YX_Music_VIP
 * @version v1.3.0
 * @author YX
 * @description YX_Music API LX Music 音源脚本 - 支持kw、kg、tx、wy、mg、qs
 * @homepage Q群：980156537
 * @license MIT
 * @updateUrl http://114.66.0.89:2333/api/releases?script=YX_Music&scriptType=sponsor&releaseType=lx&version=v1.3.0
 *
 * 支持平台: kw、kg、tx、wy、mg、qs
 * 支持音质: 128k、320k、flac、flac24bit、hires、atmos、atmos_plus、master
 *
 *   - MUSIC_QUALITY 每平台独立音质（收敛到规范标准集，高音质可直接请求由服务端解析）
 *   - actions 固定 ['musicUrl']（官方桌面/移动规范：非 local 源仅支持 musicUrl）
 *   - on handler 纯 Promise 风格：({action, source, info}) => Promise
 *   - inited 发送 status:true + sources
 *   - API_BASE 必须注入，禁止回退 localhost
 *
 * v1.1.0 变更：
 *   - QUALITY_FULL（tx/kw/qs 补 atmos_plus，wy 补 hires/atmos）
 *   - musicUrl 响应规范化：QMCv2 加密档透传 {url,ekey,qmc2_ekey,format}，
 *     汽水 CENC 加密档透传 {url,spade_a,kid,format}，由客户端本地解密
 *   - 加密封装缺 ekey 时自动请求 /api/music/key 补取解密 key
 *
 * v1.2.0 变更：
 *   - musicUrl 接入 20 分钟 URL 缓存（cacheKey = source-songId-quality，上限500条）
 *   - 同 key 并发请求合并（INFLIGHT），避免重复打服务端
 *   - 滑动窗口限流：3次/秒，窗口满时排队最长1.5秒后抛错
 *   - 仅缓存未命中时占用限流额度
 *
 * v1.3.0 变更：
 *   - httpFetch 加 JS 层超时兜底（15s，options.timeout 可覆盖）——服务端 hang 不再卡死
 *   - 网络错误/超时/非JSON 自动重试 1 次（429/401/403 业务拒绝不重试）
 *   - 音质降级链：master→atmos→hires→flac→320k→128k 自动降档（鉴权/限流不降）
 *   - 加密档（ekey/spade_a）缓存 TTL 缩短至 10 分钟，防服务端短时效 key 过期死链
 *   - lyric/pic 接入 30 分钟缓存
 *   - 更新检查 URL 统一走 API_BASE（修复头部注释与 UPDATE_URL 三处域名不一致）
 */

'use strict'

const DEV_ENABLE = false
const UPDATE_ENABLE = true

const { EVENT_NAMES, request, on, send, env, version: LX_VERSION } = globalThis.lx

const MUSIC_QUALITY = JSON.parse('{"kw":["128k","320k","flac","flac24bit","hires","atmos","atmos_plus","master"],"kg":["128k","320k","flac","hires","atmos","master"],"tx":["128k","320k","flac","flac24bit","hires","atmos","atmos_plus","master"],"wy":["128k","320k","flac","flac24bit","hires","atmos","master"],"mg":["128k","320k","flac","flac24bit","hires","atmos","master"],"qs":["128k","320k","flac","flac24bit","hires","atmos","atmos_plus","master"]}')
const MUSIC_SOURCE = Object.keys(MUSIC_QUALITY)

// ====== 运行参数 ======
const API_BASE = 'http://114.66.0.89:2333'
const CARD_KEY = 'YXMusic'


const CACHE_TTL = 1200000
const CACHE_MAX_ENTRIES = 500
const RATE_LIMIT_MAX = 3
const RATE_LIMIT_WINDOW = 1000
const RATE_LIMIT_MAX_WAIT = 1500
const LOG_DEBUG = false

const DEBUGLog = (...args) => {
  if (LOG_DEBUG) console.log('[YX_Music-DEBUG]', ...args)
}

// ====== 日志 ======
const log = {
  info: (...args) => { try { console.log('[YX_Music]', ...args) } catch(e) {} },
  error: (...args) => { try { console.error('[YX_Music ERROR]', ...args) } catch(e) {} },
  warn: (...args) => { try { console.warn('[YX_Music WARN]', ...args) } catch(e) {} },
}

// ====== API_BASE 检查：禁止回退 localhost ======
if (!API_BASE || !/^https?:\/\//.test(API_BASE)) {
  log.error('API_BASE 未配置或格式非法: "' + API_BASE + '"，所有请求都将失败')
  log.error('请联系发行版管理员在创建发行版时设置 metadata.apiUrl')
}

const httpFetch = (url, options = { method: 'GET' }) => {
  return new Promise((resolve, reject) => {
    if (!API_BASE || !/^https?:\/\//.test(API_BASE)) {
      return reject(new Error('API_BASE 未配置或格式非法'))
    }
    const timeout = options.timeout || 15000
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      reject(new Error('请求超时 ' + timeout + 'ms'))
    }, timeout)
    const headers = {
      ...(options.headers || {}),
      'User-Agent': env ? `lx-music-${env}/${LX_VERSION}` : `lx-music-request/${LX_VERSION || '1.0.0'}`,
    }

    if (CARD_KEY && /^[\x20-\x7E]*$/.test(CARD_KEY)) headers['X-Card-Key'] = CARD_KEY
    const reqOptions = { ...options, headers }
    if (!reqOptions.method) reqOptions.method = 'GET'
    // 兼容 LX 沙箱 request 的两种 callback 签名：
    //   2 参数: (err, resp)       — resp.body 包含响应体
    //   3 参数: (err, resp, body) — body 是独立解析的响应体（needle 风格）
    // 部分版本 resp.body 为 undefined，body 在第三个参数；两者都取以兜底
    request(url, reqOptions, (err, resp, body) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (err) return reject(err)
      const respBody = (resp && resp.body !== undefined && resp.body !== null)
        ? resp.body
        : body
      resolve({
        statusCode: resp ? resp.statusCode : undefined,
        headers: resp ? resp.headers : undefined,
        body: respBody,
      })
    })
  })
}

// ====== 超时保护（保留但默认不使用，脚本内部调用） ======
// const withTimeout = (promise, ms) => Promise.race([
//   promise,
//   new Promise((_, reject) => setTimeout(() => reject(new Error('请求超时(' + ms + 'ms)')), ms))
// ])

// ====== musicInfo 字段收集：透传完整字段 ======
const collectMusicInfoParams = (musicInfo, platform) => {
  if (!musicInfo) return {}
  const params = {}
  const songId = musicInfo.songmid || musicInfo.songId || musicInfo.id || musicInfo.hash
    || musicInfo.rid || musicInfo.musicId || musicInfo.copyrightId || musicInfo.songid || ''
  if (songId) params.songId = songId
  if (musicInfo.songmid) params.songmid = musicInfo.songmid
  if (musicInfo.hash) params.hash = musicInfo.hash

  const fields = ['albumAudioId', 'strMediaMid', 'mediaMid', 'copyrightId', 'rid', 'musicId',
    'albumId', 'albumName', 'albumMid', 'songname', 'songName', 'name', 'singer', 'singers', 'artist']
  for (const f of fields) {
    if (musicInfo[f] !== undefined && musicInfo[f] !== null && musicInfo[f] !== '') params[f] = musicInfo[f]
    if (musicInfo.meta && musicInfo.meta[f] !== undefined && musicInfo.meta[f] !== null && musicInfo.meta[f] !== '') params[f] = musicInfo.meta[f]
  }
  params.platform = platform
  params.source = platform  // 兼容 /api/music/info（仅读 source，不读 platform）
  return params
}

const QMC_ENC_RE = /\.(?:mflac|mgg|mmp4|ofl)(?:[?#]|$)/i

// 音频扩展名白名单：中间层转跳链接（如 yy.zddyr/kwplay.php）会把 php 误认成格式，
// 只用真正的音频扩展名，其余一律返回空串交给上层按请求音质兜底。
const AUDIO_EXT_RE = /^[a-z0-9]{2,8}$/i
const KNOWN_AUDIO_EXT = new Set(['mp3', 'flac', 'm4a', 'mp4', 'mgg', 'mflac', 'mmp4', 'ape', 'ogg', 'wav', 'aac', 'ofl'])

const detectFormatFromUrl = (url) => {
  let path = String(url)
  try {
    path = new URL(url).pathname
  } catch (e) {
    path = path.split('?')[0]
  }
  const m = path.match(/\.([a-z0-9]{2,8})$/i)
  if (!m || !AUDIO_EXT_RE.test(m[1])) return ''
  const ext = m[1].toLowerCase()
  return KNOWN_AUDIO_EXT.has(ext) ? ext : ''
}

// 独立 key 接口：GET /api/music/key?source=&songId=&quality=&key=卡密
// 兼容 {code:200,data:{ekey|key}} 与 {code:200,ekey|key} 两种包裹
const fetchKeyFromApi = async (params) => {
  const query = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => k + '=' + encodeURIComponent(String(v)))
    .join('&')
  const resp = await httpFetch(API_BASE + '/api/music/key' + (query ? '?' + query : ''), { method: 'GET' })
  let body = resp && resp.body
  if (typeof body === 'string') {
    try { body = JSON.parse(body) } catch (e) { return '' }
  }
  if (!body || typeof body !== 'object' || Number(body.code) !== 200) return ''
  const data = body.data && typeof body.data === 'object' ? body.data : body
  const ek = typeof data.ekey === 'string' ? data.ekey.trim() : ''
  if (ek) return ek
  const k = typeof data.key === 'string' ? data.key.trim() : ''
  return k
}

const normalizeMusicResult = async (respBody, params) => {
  // data 可能在顶层或 data 字段；纯字符串直链原样返回
  if (typeof respBody === 'string') return respBody
  const data = respBody.data && typeof respBody.data === 'object' ? respBody.data : respBody
  const url = typeof data.url === 'string' ? data.url : ''
  if (!url) return respBody

  const ekey = typeof data.ekey === 'string' ? data.ekey.trim() : ''

  const spadeA = (typeof data.spade_a === 'string' && data.spade_a.trim())
    || (typeof data.cencKey === 'string' && data.cencKey.trim())
    || ''

  // QMC 加密封装缺 ekey：走独立 key 接口补取（仅对加密扩展名触发，避免明文档误挂 key）
  let finalEkey = ekey
  if (!finalEkey && !spadeA && QMC_ENC_RE.test(url)) {
    try {
      const k = await fetchKeyFromApi(params)
      if (k) finalEkey = k
    } catch (e) { /* key 补取失败不阻塞播放，交客户端兜底 */ }
  }

  const format = (typeof data.format === 'string' && data.format)
    ? data.format.toLowerCase()
    : detectFormatFromUrl(url)

  if (spadeA) {
    const result = { url, spade_a: spadeA, format }
    if (typeof data.kid === 'string' && data.kid) result.kid = data.kid
    return result
  }

  if (finalEkey) {
    return { url, ekey: finalEkey, qmc2_ekey: finalEkey, format }
  }
  return url
}

const URL_CACHE = new Map()      // cacheKey -> { data, expire }
const INFLIGHT = new Map()       // cacheKey -> Promise，同一首歌并发请求合并
const requestTimeList = []       // 滑动窗口内的请求时间戳

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))


const acquireRateSlot = async () => {
  const deadline = Date.now() + RATE_LIMIT_MAX_WAIT
  for (;;) {
    const now = Date.now()
    while (requestTimeList.length > 0 && now - requestTimeList[0] >= RATE_LIMIT_WINDOW) {
      requestTimeList.shift()
    }
    if (requestTimeList.length < RATE_LIMIT_MAX) {
      requestTimeList.push(now)
      return
    }
    const wait = RATE_LIMIT_WINDOW - (now - requestTimeList[0]) + 10
    if (Date.now() + wait > deadline) {
      throw new Error('请求过于频繁，限制' + RATE_LIMIT_MAX + '次/' + (RATE_LIMIT_WINDOW / 1000) + '秒，请稍后重试')
    }
    DEBUGLog('[限流] 窗口已满，等待', wait, 'ms')
    await sleep(wait)
  }
}

const pruneCache = () => {
  const now = Date.now()
  for (const [key, val] of URL_CACHE) {
    if (val.expire <= now) URL_CACHE.delete(key)
  }
  while (URL_CACHE.size > CACHE_MAX_ENTRIES) {
    const oldest = URL_CACHE.keys().next()
    if (oldest.done) break
    URL_CACHE.delete(oldest.value)
  }
}

// 加密档（含 ekey/spade_a）响应 TTL 缩短：服务端 ekey/vkey 可能有短时效，
// 缓存后半段拿到死链比多发一次请求更伤体验（明文直链维持正常 TTL）
const ENCRYPTED_CACHE_TTL = 600000    // 加密档缓存：10 分钟

const isEncryptedResult = (data) => {
  if (!data || typeof data !== 'object') return false
  return (typeof data.ekey === 'string' && data.ekey)
    || (typeof data.qmc2_ekey === 'string' && data.qmc2_ekey)
    || (typeof data.spade_a === 'string' && data.spade_a)
}

// 缓存封装：命中直接返回；未命中占用限流额度后请求并写缓存；同 key 并发请求合并
const withUrlCache = async (cacheKey, loader, ttl) => {
  const now = Date.now()
  const cached = URL_CACHE.get(cacheKey)
  if (cached) {
    if (cached.expire > now) {
      DEBUGLog('[缓存命中]', cacheKey, '剩余', Math.round((cached.expire - now) / 1000) + 's')
      return cached.data
    }
    URL_CACHE.delete(cacheKey)
  }

  const pending = INFLIGHT.get(cacheKey)
  if (pending) {
    DEBUGLog('[合并请求]', cacheKey)
    return pending
  }

  const task = (async () => {
    await acquireRateSlot()          // 仅缓存未命中时占用限流额度
    const data = await loader()
    // v1.3.0：按响应类型分流 TTL——加密档 10 分钟，明文直链 20 分钟
    const effectiveTtl = ttl || (isEncryptedResult(data) ? ENCRYPTED_CACHE_TTL : CACHE_TTL)
    URL_CACHE.set(cacheKey, { data: data, expire: Date.now() + effectiveTtl })
    if (URL_CACHE.size > CACHE_MAX_ENTRIES) pruneCache()
    return data
  })()

  INFLIGHT.set(cacheKey, task)
  try {
    return await task
  } finally {
    INFLIGHT.delete(cacheKey)
  }
}


const QUALITY_CHAIN = {
  master: ['master', 'atmos', 'hires', 'flac24bit', 'flac', '320k', '128k'],
  atmos_plus: ['atmos_plus', 'atmos', 'hires', 'flac24bit', 'flac', '320k', '128k'],
  atmos: ['atmos', 'hires', 'flac24bit', 'flac', '320k', '128k'],
  hires: ['hires', 'flac24bit', 'flac', '320k', '128k'],
  flac24bit: ['flac24bit', 'flac', '320k', '128k'],
  flac: ['flac', '320k', '128k'],
  '320k': ['320k', '128k'],
  '128k': ['128k'],
}


const extractSongId = (source, musicInfo) => {
  if (!musicInfo) return ''
  if (source === 'kg') return musicInfo.hash || musicInfo.songmid || musicInfo.id || ''
  if (source === 'kw') return musicInfo.rid || musicInfo.songmid || musicInfo.hash || musicInfo.id || ''
  return musicInfo.songmid || musicInfo.hash || musicInfo.id || ''
}

const handleGetMusicUrl = async (source, musicInfo, quality) => {
  const songId = String(extractSongId(source, musicInfo) || '')
  if (!songId) throw new Error('无法获取歌曲ID')

  const chain = QUALITY_CHAIN[quality] || [quality || '128k']
  const errors = []

  for (let i = 0; i < chain.length; i++) {
    const q = chain[i]
    try {
      const got = await requestMusicUrlOnce(source, musicInfo, songId, q)
      if (got) {
        if (i > 0) {
          log.info('[' + source + '] ' + quality + ' 无资源，降级到 ' + q)
          // 降级成功后把最终结果写入请求档的缓存 key，二刷直接命中不再走降级链
          const reqCacheKey = source + '-' + songId + '-' + (quality || '')
          const enc = got && typeof got === 'object'
          URL_CACHE.set(reqCacheKey, {
            data: got,
            expire: Date.now() + (enc ? ENCRYPTED_CACHE_TTL : CACHE_TTL),
          })
        }
        return got
      }
    } catch (e) {
      const msg = String((e && e.message) || '')
      errors.push(q + ': ' + msg)
      // v1.3.0：业务拒绝（401/403/429）按 errCode 标记不降级，直接抛出
      if (e && (e.errCode === 401 || e.errCode === 403 || e.errCode === 429)) throw e
      // 末档（128k）仍失败则抛出汇总错误
      if (i === chain.length - 1) {
        throw new Error('所有音质档位均失败\n' + errors.join('\n'))
      }
    }
  }
  throw new Error('无法获取播放链接')
}

// 单档请求：缓存 + 限流 + 重试 + 规范化（v1.2.0 缓存 key 与 v1.3.0 重试逻辑不变）
const requestMusicUrlOnce = async (source, musicInfo, songId, quality) => {
  const params = collectMusicInfoParams(musicInfo, source)
  if (quality) params.quality = quality
  if (CARD_KEY) params.key = CARD_KEY

  // v1.2.0：缓存 key 为 source-songId-quality，同曲同音质 20 分钟内免请求
  const cacheKey = source + '-' + songId + '-' + (quality || '')
  return await withUrlCache(cacheKey, async () => {
    const query = Object.entries(params)
      .filter(([, v]) => v !== undefined && v !== null && v !== '')
      .map(([k, v]) => k + '=' + encodeURIComponent(String(v)))
      .join('&')
    const url = API_BASE + '/api/music/url' + (query ? '?' + query : '')

    // v1.3.1：单次请求——检查 HTTP 5xx 与业务 code 500，标记可重试性
    const once = async () => {
      const resp = await httpFetch(url, { method: 'GET' })
      let respBody = resp && resp.body
      if (typeof respBody === 'string') {
        try { respBody = JSON.parse(respBody) } catch (e) {
          const err = new Error('服务端返回非 JSON 数据'); err.retryable = true; throw err
        }
      }
      if (!respBody || typeof respBody !== 'object') {
        const err = new Error('空响应'); err.retryable = true; throw err
      }
      if (resp && resp.statusCode >= 500) {
        const err = new Error('服务器错误(HTTP ' + resp.statusCode + ')'); err.retryable = true; throw err
      }
      // 业务 500：超时/上游抖动可重试；无版权/下架为确定性失败（服务端已负缓存），不重试
      if (Number(respBody.code) === 500) {
        const m = String(respBody.message || '服务器错误')
        const deterministic = /无版权|已下架|不在您的权限|权限范围/.test(m)
        const err = new Error(m); err.retryable = !deterministic
        throw err
      }
      return { resp, respBody }
    }

    // v1.3.1：网络错误/超时/5xx/业务超时类最多重试 1 次；401/403/429 与确定性失败不重试。
    // 取链失败走 throw → withUrlCache 的 task reject → 不写 URL_CACHE（失败不缓存，下次可重取）。
    let result
    let lastErr
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        result = await once()
        break
      } catch (e) {
        lastErr = e
        const msg = String((e && e.message) || '')
        const retryable = (e && e.retryable) === true
          || msg.includes('请求超时') || msg.includes('非 JSON') || msg.includes('空响应')
        if (!retryable || attempt === 1) break
        DEBUGLog('[重试] 第' + (attempt + 1) + '次失败:', msg)
      }
    }
    if (!result) throw lastErr || new Error('取链失败')

    const { respBody } = result
    switch (respBody.code) {
      case 200:
        return await normalizeMusicResult(respBody, params)
      case 401:
      case 403: {
        const err = new Error(respBody.message || '鉴权失败')
        err.errCode = respBody.code
        throw err
      }
      case 429: {
        const err = new Error('请求过速')
        err.errCode = 429
        throw err
      }
      default:
        throw new Error(respBody.message || ('未知错误 code=' + respBody.code))
    }
  })
}

// ====== 获取歌词 ======
const handleGetLyric = async (source, musicInfo) => {
  const params = collectMusicInfoParams(musicInfo, source)
  params.action = 'lyric'
  if (CARD_KEY) params.key = CARD_KEY
  // v1.3.0：歌词接入缓存（30分钟）——同曲歌词基本不变，翻歌回看不再重复请求
  const songId = String(params.songId || params.songmid || params.hash || '')
  const cacheKey = 'lyric-' + source + '-' + songId
  try {
    return await withUrlCache(cacheKey, async () => {
      const query = Object.entries(params)
        .filter(([, v]) => v !== undefined && v !== null && v !== '')
        .map(([k, v]) => k + '=' + encodeURIComponent(String(v)))
        .join('&')
      const url = API_BASE + '/api/music/info' + (query ? '?' + query : '')
      const resp = await httpFetch(url, { method: 'GET' })
      let respBody = resp && resp.body
      if (typeof respBody === 'string') {
        try { respBody = JSON.parse(respBody) } catch (e) { respBody = null }
      }
      if (!respBody || respBody.code !== 200) return { lyric: '', tlyric: null, rlyric: null, lxlyric: null }
      const data = respBody.data || respBody
      return {
        lyric: data.lyric || '',
        tlyric: data.tlyric || null,
        rlyric: data.rlyric || null,
        lxlyric: data.lxlyric || null,
      }
    }, 1800000)
  } catch (e) {
    return { lyric: '', tlyric: null, rlyric: null, lxlyric: null }
  }
}

// ====== 获取封面 ======
const handleGetPic = async (source, musicInfo) => {
  const params = collectMusicInfoParams(musicInfo, source)
  params.action = 'pic'
  if (CARD_KEY) params.key = CARD_KEY
  // v1.3.0：封面接入缓存（30分钟）——同曲封面不变
  const songId = String(params.songId || params.songmid || params.hash || '')
  const cacheKey = 'pic-' + source + '-' + songId
  try {
    return await withUrlCache(cacheKey, async () => {
      const query = Object.entries(params)
        .filter(([, v]) => v !== undefined && v !== null && v !== '')
        .map(([k, v]) => k + '=' + encodeURIComponent(String(v)))
        .join('&')
      const url = API_BASE + '/api/music/info' + (query ? '?' + query : '')
      const resp = await httpFetch(url, { method: 'GET' })
      let respBody = resp && resp.body
      if (typeof respBody === 'string') {
        try { respBody = JSON.parse(respBody) } catch (e) { return '' }
      }
      if (!respBody || respBody.code !== 200) return ''
      const data = respBody.data || respBody
      return data.pic || data.url || ''
    }, 1800000)
  } catch (e) { return '' }
}

// ====== on request（严格对齐 ikun：纯 Promise 风格，无 withTimeout） ======
on(EVENT_NAMES.request, ({ action, source, info }) => {
  switch (action) {
    case 'musicUrl':
      return handleGetMusicUrl(source, info.musicInfo, info.type)
    case 'lyric':
      return handleGetLyric(source, info.musicInfo)
    case 'pic':
      return handleGetPic(source, info.musicInfo)
    default:
      return Promise.reject('action not support: ' + action)
  }
})

// ====== 构建 sources（每平台独立 qualitys，参考 ikun） ======
// v1.5.16：actions 固定 ['musicUrl'] —— 官方桌面/移动规范均规定非 local 源仅支持
// musicUrl；声明 lyric/pic 会被官方客户端过滤，且可能导致严格第三方客户端初始化失败。
const musicSources = {}
MUSIC_SOURCE.forEach((item) => {
  musicSources[item] = {
    name: item,
    type: 'music',
    actions: ['musicUrl'],
    qualitys: MUSIC_QUALITY[item],
  }
})

// ====== 发送 inited（参考 ikun：status: true + openDevTools） ======
send(EVENT_NAMES.inited, {
  status: true,
  openDevTools: DEV_ENABLE,
  sources: musicSources,
})

// ====== 更新检查（v1.3.5+：inited 后异步调用，发现新版本发 updateAlert） ======
const SCRIPT_VERSION = 'v1.3.0'
// v1.3.0：更新检查统一走 API_BASE（修复三处域名不一致：updateUrl/UPDATE_URL/API_BASE）
const UPDATE_URL = API_BASE + '/api/releases?script=YX_Music_VIP&scriptType=sponsor&releaseType=lx&version=' + SCRIPT_VERSION

const parseVer = (s) => {
  const m = String(s || '').match(/\d+(?:\.\d+)+/)
  if (!m) return null
  return m[0].split('.').map((n) => parseInt(n, 10))
}

const cmpVer = (a, b) => {
  const va = parseVer(a)
  const vb = parseVer(b)
  if (!va || !vb) return 0
  const len = Math.max(va.length, vb.length)
  for (let i = 0; i < len; i++) {
    const x = va[i] || 0
    const y = vb[i] || 0
    if (x > y) return 1
    if (x < y) return -1
  }
  return 0
}

const checkUpdate = async () => {
  try {
    if (!UPDATE_ENABLE) return
    log.info('检查更新: ' + UPDATE_URL)
    // v1.4.14 修复：httpFetch resolve 的是 { statusCode, headers, body } 包装对象，
    // 旧模板误将包装对象整体 JSON.parse（等价于 parse "[object Object]"），
    // 必然抛 SyntaxError 静默 return —— 导致所有脚本更新检查永远失效、
    // 用户端永远收不到新版本提示（旧脚本用户长期滞留旧版）。
    // v1.3.0：checkUpdate 直接走 httpFetch（不进 withUrlCache），不占用播放限流额度；
    // 但 15s 超时兜底生效，服务端 hang 时不再拖慢启动。
    const resp = await httpFetch(UPDATE_URL, { method: 'GET', timeout: 10000 })
    if (!resp || resp.statusCode !== 200) return
    let respBody = resp.body
    if (typeof respBody === 'string') {
      try { respBody = JSON.parse(respBody) } catch (e) { return }
    }
    if (!respBody || typeof respBody !== 'object') return
    if (respBody.code !== 200 || !respBody.data || !respBody.data.version) return
    const latestVersion = respBody.data.version
    if (cmpVer(latestVersion, SCRIPT_VERSION) > 0) {
      // 服务端返回相对路径，需补全为绝对 URL
      const absUrl = respBody.data.url && String(respBody.data.url).indexOf('http') === 0
        ? respBody.data.url
        : API_BASE + (respBody.data.url || '')
      log.info('发现新版本 ' + latestVersion + ' -> ' + absUrl)
      send(EVENT_NAMES.updateAlert, {
        log: respBody.data.updateLog || ('发现新版本 ' + latestVersion),
        updateUrl: absUrl,
      })
    } else {
      log.info('当前已是最新版本: ' + SCRIPT_VERSION)
    }
  } catch (e) {
    log.warn('更新检查失败: ' + (e && e.message))
  }
}

// 异步调用（不阻塞 inited；失败静默，不影响正常音源功能）
checkUpdate()
