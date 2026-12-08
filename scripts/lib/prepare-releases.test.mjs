import assert from 'node:assert/strict';
import test from 'node:test';
import { selectDesktopAssets } from './prepare-releases.mjs';

const release = (tag, version, suffixes, options = {}) => ({
  tag_name: tag, draft: false, prerelease: false, published_at: '2026-12-08T11:00:00Z',
  assets: suffixes.map((suffix) => {
    const name = `AnhePlayer_${version}_${suffix}`;
    return { name, state: 'uploaded', size: 100, download_count: 0,
      digest: `sha256:${'a'.repeat(64)}`, browser_download_url: `https://github.com/raclen/AnhePlayer/releases/download/${tag}/${name}` };
  }), ...options,
});

test('按架构独立选择已上传的最新预览包，不选草稿和更新器附件', () => {
  const windows = release('v1.0.71', '1.0.71', ['x64-setup.exe', 'aarch64.app.tar.gz']);
  const linux = release('v1.0.70', '1.0.70', ['amd64.deb']);
  const draft = release('v1.0.72', '1.0.72', ['aarch64.dmg', 'amd64.deb'], { draft: true });
  const beta = release('desktop-beta-20261208', '1.0.69', ['aarch64.dmg', 'amd64.deb'], { prerelease: true });
  const older = release('v1.0.67', '1.0.67', ['amd64.deb', 'aarch64.dmg']);
  const assets = selectDesktopAssets([beta, older, windows, draft, linux]);
  assert.equal(assets['desktop-linux'].tag, 'v1.0.70');
  assert.equal(assets['desktop-macos'].tag, 'desktop-beta-20261208');
  assert.equal(assets['desktop-macos'].downloadCount, 0);
  assert.equal(assets['desktop-linux'].sha256, 'a'.repeat(64));
});

test('跳过不匹配的资产且不从旧包借用 SHA-256 或下载数据', () => {
  const stable = release('v1.0.70', '1.0.70', ['aarch64.dmg']);
  const wrongVersion = release('v1.0.71', '1.0.72', ['aarch64.dmg']);
  const notUploaded = release('v1.0.73', '1.0.73', ['aarch64.dmg']);
  const unrelated = release('v1.0.74', '1.0.74', ['aarch64.dmg']);
  unrelated.assets[0].browser_download_url = 'https://example.invalid/asset';
  notUploaded.assets[0].state = 'new';
  stable.assets[0].digest = null;
  stable.assets[0].download_count = undefined;
  const beta = release('desktop-beta-20261208', '1.0.70', ['aarch64.dmg'], { prerelease: true });
  const asset = selectDesktopAssets([beta, wrongVersion, notUploaded, unrelated, stable])['desktop-macos'];
  assert.equal(asset.tag, 'v1.0.70');
  assert.equal(asset.sha256, null);
  assert.equal(asset.downloadCount, null);
});
