/**
 * @name 风宝v1
 * @version 1.0.0
 * @author 风宝
 */

const { EVENT_NAMES, request, on, send, env, version } = globalThis.lx;
const cryptoApi = globalThis.lx.utils && globalThis.lx.utils.crypto;

const QUALS = ['128k', '320k', 'flac', 'flac24bit'];

const GW = {
  appId: 'qingmusic-android',
  appVersion: '1.4.0',
  key: 'qm-gw-7c1f4e9a2b8d5360e1a7c4f9b2d8036c',
  base: 'https://musicserver.haitangw.cc/v1',
  ticketPath: '/gateway/ticket',
  resolvePath: '/music/resolve-url',
};

const GW_LEVEL = {
  kg: { '128k': 'standard', '320k': 'exhigh', flac: 'lossless', flac24bit: 'hires' },
  tx: { '128k': 'standard', '320k': 'exhigh', flac: 'lossless', flac24bit: 'lossless' },
  wy: { '128k': 'standard', '320k': 'exhigh', flac: 'lossless', flac24bit: 'lossless' },
};

const KW_BR = { '128k': '128kmp3', '320k': '320kmp3', flac: '2000kflac', flac24bit: '4000kflac' };

const randomHex = (len) => {
  if (cryptoApi && typeof cryptoApi.randomBytes === 'function') {
    try {
      const raw = cryptoApi.randomBytes(Math.ceil(len / 2));
      if (typeof raw === 'string') {
        const s = raw.replace(/[^0-9a-f]/gi, '').toLowerCase();
        if (s.length >= len) return s.slice(0, len);
      } else if (raw && typeof raw.length === 'number') {
        let out = '';
        for (let i = 0; i < raw.length && out.length < len; i++) {
          out += (raw[i] & 0xff).toString(16).padStart(2, '0');
        }
        if (out.length >= len) return out.slice(0, len);
      }
    } catch (e) {}
  }
  let out = '';
  const chars = '0123456789abcdef';
  for (let i = 0; i < len; i++) out += chars.charAt(Math.floor(Math.random() * 16));
  return out;
};

const rotr = (x, n) => ((x >>> n) | (x << (32 - n))) >>> 0;

const utf8Bytes = (str) => {
  const bytes = [];
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    if (c < 0x80) bytes.push(c);
    else if (c < 0x800) bytes.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
      const d = str.charCodeAt(++i);
      if (d >= 0xdc00 && d <= 0xdfff) {
        const cp = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00);
        bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
      } else {
        bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
        i--;
      }
    } else bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return bytes;
};

const sha256Bytes = (inputBytes) => {
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  let bytes = inputBytes.slice();
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  bytes.push(0, 0, 0, 0, (bitLen >>> 24) & 255, (bitLen >>> 16) & 255, (bitLen >>> 8) & 255, bitLen & 255);

  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = new Array(64);

  for (let off = 0; off < bytes.length; off += 64) {
    for (let t = 0; t < 16; t++) {
      const i = off + t * 4;
      w[t] = ((bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3]) >>> 0;
    }
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3);
      const s1 = rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10);
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let t = 0; t < 64; t++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[t] + w[t]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((x) => x.toString(16).padStart(8, '0'))
    .join('');
};

const sha256Hex = (str) => sha256Bytes(utf8Bytes(str));

const hmac = (key, data) => {
  let keyBytes = utf8Bytes(key);
  if (keyBytes.length > 64) {
    const kh = sha256Bytes(keyBytes);
    keyBytes = [];
    for (let i = 0; i < kh.length; i += 2) keyBytes.push(parseInt(kh.substr(i, 2), 16));
  }
  const k = new Array(64).fill(0);
  for (let i = 0; i < keyBytes.length; i++) k[i] = keyBytes[i];

  const inner = [];
  const outer = [];
  for (let i = 0; i < 64; i++) {
    inner.push(k[i] ^ 0x36);
    outer.push(k[i] ^ 0x5c);
  }
  const innerHex = sha256Bytes(inner.concat(utf8Bytes(data)));
  const innerBytes = [];
  for (let i = 0; i < innerHex.length; i += 2) innerBytes.push(parseInt(innerHex.substr(i, 2), 16));
  return sha256Bytes(outer.concat(innerBytes));
};

const urlPath = (u) => {
  let n = String(u);
  const i = n.indexOf('://');
  if (i !== -1) n = n.slice(i + 3);
  const s = n.indexOf('/');
  if (s === -1) return '/';
  let p = n.slice(s);
  const h = p.indexOf('#');
  if (h !== -1) p = p.slice(0, h);
  const q = p.indexOf('?');
  if (q !== -1) p = p.slice(0, q);
  return p || '/';
};

const toText = (value) => {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value);
    } catch (e) {
      return '';
    }
  }
  return String(value);
};

const parseJson = (raw, label) => {
  if (raw && typeof raw === 'object') return raw;
  const text = toText(raw);
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error(label + '响应不是合法 JSON: ' + text.slice(0, 120));
  }
};

const httpRequest = (url, options) =>
  new Promise((resolve, reject) => {
    const opts = Object.assign({}, options);
    if (opts.method) opts.method = String(opts.method).toUpperCase();
    request(url, opts, (err, resp, body) => {
      if (err) {
        reject(err);
        return;
      }
      const payload = body !== undefined && body !== null ? body : resp && resp.body;
      const status = resp && (resp.statusCode || resp.status);
      if (payload == null || payload === '') {
        reject(new Error('empty response' + (status ? ' (HTTP ' + status + ')' : '')));
        return;
      }
      resolve(toText(payload));
    });
  });

const deviceId = (() => {
  try {
    return 'qingmusic-android-' + randomHex(32);
  } catch (e) {
    return 'qingmusic-android-' + Date.now().toString(16);
  }
})();

let ticketCache = { ticket: '', expiresAt: 0 };

const gwHeaders = (method, url, bodyStr) => {
  const ts = String(Date.now());
  const nonce = randomHex(32);
  const canonical = [
    GW.appId, ts, nonce, String(method || 'GET').toUpperCase(),
    urlPath(url), sha256Hex(bodyStr == null ? '' : bodyStr),
  ].join('\n');
  return {
    'X-Request-Id': 'qm-' + Date.now().toString(36) + '-' + randomHex(10),
    'X-Qing-App-Id': GW.appId,
    'X-Qing-App-Version': GW.appVersion,
    'X-Qing-Device-Id': deviceId,
    'X-Qing-Ts': ts,
    'X-Qing-Nonce': nonce,
    'X-Qing-Sign': hmac(GW.key, canonical),
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'User-Agent': 'lx-music-' + (env || 'desktop') + '/' + (version || '2.0.0'),
  };
};

let ticketPending = null;

const getTicket = async () => {
  const now = Date.now();
  if (ticketCache.ticket && now < ticketCache.expiresAt) return ticketCache.ticket;
  if (ticketPending) return ticketPending;

  ticketPending = (async () => {
    const body = { deviceId, appVersion: GW.appVersion, platform: 'android' };
    const data = JSON.stringify(body);
    const url = GW.base + GW.ticketPath;
    const headers = gwHeaders('POST', url, data);
    const respBody = await httpRequest(url, { method: 'POST', headers, body: data, timeout: 5000 });
    const dataObj = parseJson(respBody, '网关票据');
    if (!dataObj || !dataObj.ticket) {
      throw new Error('领取网关票据失败: ' + ((dataObj && (dataObj.message || dataObj.code)) || 'empty'));
    }
    const ttl = Number(dataObj.expiresAt);
    ticketCache = {
      ticket: dataObj.ticket,
      expiresAt: Number.isFinite(ttl) && ttl > 0
        ? Math.max(ttl - 1800000, now + 1800000)
        : now + 1800000,
    };
    return ticketCache.ticket;
  })();

  try {
    return await ticketPending;
  } finally {
    ticketPending = null;
  }
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const requestGatewayUrl = async (source, rid, level, timeout, ticket) => {
  const url = GW.base + GW.resolvePath;
  const data = JSON.stringify({ source, rid: String(rid), level });
  const headers = gwHeaders('POST', url, data);
  headers.Authorization = 'Bearer ' + ticket;
  const response = await httpRequest(url, { method: 'POST', headers, body: data, timeout });
  return parseJson(response, '网关取链');
};

const isUsableGatewayUrl = (r) => r && r.code === 0 && r.data && r.data.url && !r.data.need_decrypt;
const isGatewayTicketError = (r) => /ticket/i.test(String((r && (r.reason || r.message)) || ''));

const gwResolve = async (source, rid, level) => {
  let lastResult = null;
  let lastError = null;
  const attempt = async (lv, timeoutMs) => {
    const r = await getTicket().then((ticket) => requestGatewayUrl(source, rid, lv || level, timeoutMs, ticket))
      .catch((e) => { lastError = e; return null; });
    if (r) { lastResult = r; lastError = null; }
    return r;
  };

  let result = await attempt(level, 8000);
  if (result && result.code !== 0 && isGatewayTicketError(result)) {
    ticketCache = { ticket: '', expiresAt: 0 };
    result = await attempt(level, 8000);
  }
  if (isUsableGatewayUrl(result)) return result.data.url;

  await sleep(300);
  result = await attempt(level, 4000);
  if (isUsableGatewayUrl(result)) return result.data.url;

  await sleep(1200);
  result = await attempt('lossless', 4000);
  if (isUsableGatewayUrl(result)) return result.data.url;

  const detail = (lastResult && (lastResult.message || lastResult.code)) ||
    (lastError && lastError.message) || '获取音乐链接失败';
  throw new Error(detail);
};

const gwResolveQQ = async (mids, level) => {
  const deadline = Date.now() + 16000;
  let ticket = await getTicket();
  let refreshedTicket = false;
  let encryptedMid;
  let lastError;

  const attempt = async (mid, quality) => {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new Error('QQ 音乐取链超时');
    return requestGatewayUrl('tx', mid, quality, Math.min(5500, remaining), ticket);
  };
  for (const mid of mids) {
    let result;
    try {
      result = await attempt(mid, level);
    } catch (error) {
      lastError = error;
      continue;
    }
    if (result && result.code !== 0 && isGatewayTicketError(result)) {
      if (refreshedTicket) throw new Error('QQ 音乐网关票据失效');
      refreshedTicket = true;
      ticketCache = { ticket: '', expiresAt: 0 };
      if (deadline - Date.now() <= 5000) throw new Error('QQ 音乐取链超时');
      ticket = await getTicket();
      try {
        result = await attempt(mid, level);
      } catch (error) {
        lastError = error;
        continue;
      }
      if (result && result.code !== 0 && isGatewayTicketError(result)) {
        throw new Error('QQ 音乐网关票据失效');
      }
    }
    if (isUsableGatewayUrl(result)) return result.data.url;
    if (result?.data?.need_decrypt && !encryptedMid) encryptedMid = mid;
  }

  if (encryptedMid && level !== 'lossless' && Date.now() < deadline) {
    const result = await attempt(encryptedMid, 'lossless');
    if (isUsableGatewayUrl(result)) return result.data.url;
  }
  if (Date.now() >= deadline) throw new Error('QQ 音乐取链超时');
  throw lastError || new Error('QQ 音乐网关未返回播放地址');
};

const kwUrl = async (rid, type) => {
  const br = KW_BR[type];
  if (!br) throw new Error('不支持的音质: ' + type);
  const source = 'kwplayerhd_ar_4.3.0.8_tianbao_T1A_qirui.apk';
  const url =
    'https://nmobi.kuwo.cn/mobi.s?f=web&user=0&source=' + encodeURIComponent(source) +
    '&type=convert_url_with_sign&rid=' + encodeURIComponent(rid) + '&br=' + br;

  const fetchOnce = async (timeoutMs) => {
    const data = await httpRequest(url, {
      method: 'GET',
      timeout: timeoutMs,
      headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android) AppleWebKit/537.36' },
    });
    return parseJson(data, '酷我取链');
  };

  let dataObj = await fetchOnce(8000).catch((e) => ({ __error: e }));
  if (dataObj && dataObj.__error) {
    await new Promise((r) => setTimeout(r, 300));
    dataObj = await fetchOnce(6000).catch((e) => ({ __error: e }));
    if (dataObj && dataObj.__error) throw dataObj.__error;
  }

  if (!dataObj || dataObj.code !== 200 || !dataObj.data || !dataObj.data.url) {
    throw new Error((dataObj && dataObj.msg) || '获取失败 (code: ' + (dataObj && dataObj.code) + ')');
  }
  return dataObj.data.url;
};

const metaOf = (info) => (info && info.meta) || {};

const pick = (...values) => {
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v !== undefined && v !== null && v !== '') return v;
  }
  return '';
};

const getMusicUrl = async (source, musicInfo, type) => {
  if (!musicInfo) throw new Error('缺少歌曲信息');
  const meta = metaOf(musicInfo);
  const baseId = pick(musicInfo.id);

  if (source === 'kw') {
    const rid = pick(musicInfo.songmid, meta.songId, musicInfo.rid, musicInfo.hash, baseId);
    if (!rid) throw new Error('缺少歌曲ID');
    return kwUrl(rid, type);
  }
  if (source === 'kg') {
    const hash = pick(musicInfo.hash, meta.hash, musicInfo.songmid, baseId);
    if (!hash) throw new Error('无法找到歌曲标识符');
    return gwResolve('kg', hash, GW_LEVEL.kg[type] || 'lossless');
  }
  if (source === 'tx') {
    const validMid = (...values) => values.map((value) => String(value ?? '').trim())
      .find((value) => /^[a-z0-9]{1,32}$/i.test(value) && !/^(undefined|null)$/i.test(value));
    const songMid = validMid(musicInfo.songmid, musicInfo.mid, meta.musicId, meta.songId, baseId);
    const mediaMid = validMid(musicInfo.strMediaMid, meta.strMediaMid, musicInfo.file?.media_mid, musicInfo.media_mid);
    const mids = [...new Set([songMid, mediaMid].filter(Boolean))];
    if (!mids.length) throw new Error('缺少 QQ 音乐歌曲标识');
    return gwResolveQQ(mids, GW_LEVEL.tx[type] || 'lossless');
  }
  if (source === 'wy') {
    const id = pick(musicInfo.songmid, meta.songId, baseId);
    if (!id) throw new Error('缺少歌曲ID');
    return gwResolve('wy', id, GW_LEVEL.wy[type] || 'lossless');
  }
  throw new Error('不支持的音源: ' + source);
};

on(EVENT_NAMES.request, ({ source, action, info }) => {
  if (action !== 'musicUrl') return Promise.reject(new Error('不支持的操作'));
  return getMusicUrl(source, info.musicInfo, info.type)
    .then((url) => {
      console.log('[风宝v1] ' + source + ' ' + info.type + ' 取链成功');
      return url;
    })
    .catch((err) => {
      console.log('[风宝v1] ' + source + ' ' + info.type + ' 取链失败: ' + err.message);
      return Promise.reject(err);
    });
});

send(EVENT_NAMES.inited, {
  openDevTools: false,
  sources: {
    kw: { name: '酷我音乐', type: 'music', actions: ['musicUrl'], qualitys: QUALS },
    kg: { name: '酷狗音乐', type: 'music', actions: ['musicUrl'], qualitys: QUALS },
    tx: { name: 'QQ音乐', type: 'music', actions: ['musicUrl'], qualitys: QUALS },
    wy: { name: '网易云音乐', type: 'music', actions: ['musicUrl'], qualitys: QUALS },
  },
});