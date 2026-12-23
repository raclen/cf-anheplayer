import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs/promises'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { classifySourceStatus, verifyAudioUrl } from './check-sources.mjs'
import { isNetworkSourceError, publicSourceError, sanitizeSourceStatusPayload } from './lib/source-status-errors.mjs'

async function withFetch(mock, run) {
  const original = globalThis.fetch
  globalThis.fetch = mock
  try { await run() } finally { globalThis.fetch = original }
}

const audio = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(1024)])

test('读取真实字节，兼容 text/plain 的音频', async () => {
  await withFetch(async () => new Response(audio, { status: 206, headers: { 'content-type': 'text/plain' } }), async () => {
    assert.equal((await verifyAudioUrl('https://example.test/audio')).ok, true)
  })
})

test('拒绝 JSON 错误、伪音频错误体与空响应', async () => {
  for (const [body, type] of [['{"code":401}', 'application/json'], ['<html>error</html>', 'audio/mpeg'], ['', 'audio/mpeg']]) {
    await withFetch(async () => new Response(body, { headers: { 'content-type': type } }), async () => {
      assert.equal((await verifyAudioUrl('https://example.test/audio')).ok, false)
    })
  }
})

test('Range 被拒绝时使用普通 GET 验证，不关闭拉流检查', async () => {
  let calls = 0
  await withFetch(async (_url, options) => {
    calls++
    if (calls === 1) {
      assert.equal(options.headers.range, 'bytes=0-2047')
      return new Response('', { status: 416 })
    }
    assert.equal(options.headers.range, undefined)
    return new Response(audio, { headers: { 'content-type': 'audio/mpeg' } })
  }, async () => {
    assert.equal((await verifyAudioUrl('https://example.test/audio')).ok, true)
    assert.equal(calls, 2)
  })
})

test('局部复测合并既有记录，不删除未选中的音源', async () => {
  await fs.mkdir('temp', { recursive: true })
  const dir = await fs.mkdtemp(path.resolve('temp/check-sources-fixture-'))
  const previous = {
    id: 'preserved-source', title: '保留的音源', category: '优质', status: 'available',
    stats: { ok: 1, tested: 1, total: 1 }, platforms: [], history: [], checkedAt: '2026-01-01T00:00:00Z',
  }
  try {
    await fs.writeFile(path.join(dir, 'targeted.js'), `/** @name 合成回归音源 */
      lx.on(lx.EVENT_NAMES.request, () => 'https://example.test/audio');
      lx.send(lx.EVENT_NAMES.inited, { sources: { wy: { qualitys: ['128k'] } } });`)
    const out = path.join(dir, 'status.json')
    const dataOut = path.join(dir, 'data.json')
    await fs.writeFile(out, JSON.stringify({ sources: [previous] }))
    // 此合成音源没有上游服务，仅为合并逻辑关闭网络校验；正式检测仍默认校验真实音频。
    await promisify(execFile)(process.execPath, [
      'scripts/check-sources.mjs', '--dir', dir, '--remote', path.join(dir, 'missing.json'),
      '--only', 'targeted', '--no-verify', '--out', out, '--data-out', dataOut,
    ])
    const result = JSON.parse(await fs.readFile(out, 'utf8'))
    assert.equal(result.summary.total, 2)
    assert.deepEqual(result.sources.find((source) => source.id === previous.id), previous)
    assert.equal(result.checkScope, 'filtered')
    assert.equal(await fs.readFile(dataOut, 'utf8'), await fs.readFile(out, 'utf8'))
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
})

test('保留 HTTP 状态码与网络错误类型', async () => {
  await withFetch(async () => new Response('', { status: 404 }), async () => {
    assert.match((await verifyAudioUrl('https://example.test/audio')).error, /HTTP 404/)
  })
  await withFetch(async () => { throw new TypeError('fetch failed', { cause: { code: 'ENOTFOUND' } }) }, async () => {
    assert.match((await verifyAudioUrl('https://example.test/audio')).error, /ENOTFOUND/)
  })
})

test('仅全平台网络错误会标记为检测环境异常', () => {
  assert.equal(isNetworkSourceError('取流检测网络失败：UND_ERR_CONNECT_TIMEOUT'), true)
  assert.equal(isNetworkSourceError('拉流网络失败：ENOTFOUND'), true)
  assert.equal(isNetworkSourceError('取流检测失败：HTTP 500'), false)
  assert.equal(isNetworkSourceError('音源未返回播放地址'), false)
  assert.equal(classifySourceStatus([]), 'untested')
  assert.equal(classifySourceStatus([{ tested: true, ok: false, networkError: true }]), 'network_error')
  assert.equal(classifySourceStatus([
    { tested: true, ok: false, networkError: true },
    { tested: true, ok: false, networkError: false },
  ]), 'unavailable')
  assert.equal(classifySourceStatus([
    { tested: true, ok: true, networkError: false },
    { tested: true, ok: false, networkError: true },
  ]), 'partial')
})

test('全平台连接超时时输出检测环境异常而非音源不可用', async () => {
  await fs.mkdir('temp', { recursive: true })
  const dir = await fs.mkdtemp(path.resolve('temp/check-sources-network-'))
  try {
    await fs.writeFile(path.join(dir, 'network-timeout.js'), `/** @name 网络超时回归源 */
      lx.on(lx.EVENT_NAMES.request, () => {
        const error = new Error('connect timeout')
        error.code = 'UND_ERR_CONNECT_TIMEOUT'
        return Promise.reject(error)
      })
      lx.send(lx.EVENT_NAMES.inited, { sources: { wy: { qualitys: ['128k'] } } })`)
    const out = path.join(dir, 'status.json')
    const dataOut = path.join(dir, 'data.json')
    await promisify(execFile)(process.execPath, [
      'scripts/check-sources.mjs', '--dir', dir, '--remote', path.join(dir, 'missing.json'),
      '--only', 'network-timeout', '--no-verify', '--out', out, '--data-out', dataOut,
    ])
    const result = JSON.parse(await fs.readFile(out, 'utf8'))
    assert.equal(result.sources[0].status, 'network_error')
    assert.equal(result.summary.networkError, 1)
    assert.equal(result.summary.unavailable, 0)
    assert.equal(result.summary.platformsNetworkError, 1)
    assert.equal(result.sources[0].platforms[0].networkError, true)
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
})

test('公开 JSON 只保留错误分类、状态码和允许的网络错误码', () => {
  const payload = { sources: [{
    initError: '在线音源下载失败：HTTP 403 https://example.invalid/raw?auth=fixture',
    platforms: [
      { ok: false, error: '拉流网络失败：ENOTFOUND cdn.example.invalid/signed?value=fixture', urlHost: null },
      { ok: false, error: '服务器原始错误 C:/fixture/private.js auth=fixture' },
      { ok: true, error: null, urlHost: 'cdn.example.invalid/file' },
    ],
  }] }
  const clean = sanitizeSourceStatusPayload(payload)
  assert.equal(clean.sources[0].initError, '在线音源下载失败：HTTP 403')
  assert.equal(clean.sources[0].platforms[0].error, '拉流网络失败：ENOTFOUND')
  assert.equal(clean.sources[0].platforms[1].error, '取流检测失败')
  assert.equal(clean.sources[0].platforms[2].urlHost, null)
  assert.doesNotMatch(JSON.stringify(clean), /fixture|example\.invalid|\/raw\?auth=/)
  assert.deepEqual(sanitizeSourceStatusPayload(clean), clean)
  assert.equal(publicSourceError(new Error('TimeoutError: https://example.invalid'), '初始化'), '初始化超时')
})
