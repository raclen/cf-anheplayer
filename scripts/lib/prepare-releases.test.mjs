import assert from 'node:assert/strict';
import test from 'node:test';
import { collectDownloadStats, selectDesktopAssets } from './prepare-releases.mjs';

const release = (tag, version, suffixes, options = {}) => {
  const { repo = 'AnhePlayer-Desktop', ...rest } = options;
  return {
    tag_name: tag, draft: false, prerelease: false, published_at: '2026-12-08T11:00:00Z',
    assets: suffixes.map((suffix) => {
      const name = `AnhePlayer_${version}_${suffix}`;
      return { name, state: 'uploaded', size: 100, download_count: 0,
        digest: `sha256:${'a'.repeat(64)}`, browser_download_url: `https://github.com/raclen/${repo}/releases/download/${tag}/${name}` };
    }), repo, ...rest,
  };
};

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
  assert.equal(asset.totalDownloads, null);
});

test('分别累计历代 Linux 和 macOS 安装包，下载链接仍指向最新版本', () => {
  const latest = release('v1.0.72', '1.0.72', ['amd64.deb', 'aarch64.dmg']);
  const older = release('v1.0.71', '1.0.71', ['amd64.deb', 'aarch64.dmg']);
  const beta = release('desktop-beta-20261206', '1.0.62', ['amd64.deb', 'aarch64.dmg'], { prerelease: true });
  latest.assets[0].download_count = 1;
  latest.assets[1].download_count = 2;
  older.assets[0].download_count = 3;
  older.assets[1].download_count = 4;
  beta.assets[0].download_count = 20;
  beta.assets[1].download_count = 34;
  const assets = selectDesktopAssets([beta, older, latest]);
  assert.equal(assets['desktop-linux'].totalDownloads, 24);
  assert.equal(assets['desktop-macos'].totalDownloads, 40);
  assert.equal(assets['desktop-linux'].downloadCount, 1);
  assert.equal(assets['desktop-macos'].downloadCount, 2);
  assert.equal(assets['desktop-linux'].downloadUrl, latest.assets[0].browser_download_url);
  assert.equal(assets['desktop-macos'].downloadUrl, latest.assets[1].browser_download_url);
});

test('累计不包含草稿、其他预发布、未上传资产、错误链接和更新器附件', () => {
  const valid = release('v1.0.72', '1.0.72', ['amd64.deb', 'aarch64.dmg', 'amd64.deb.sig', 'aarch64.app.tar.gz', 'x64-setup.exe', 'x64_en-US.msi', 'latest.json']);
  valid.assets.forEach((asset) => { asset.download_count = 7; });
  const draft = release('v1.0.73', '1.0.73', ['amd64.deb', 'aarch64.dmg'], { draft: true });
  const preview = release('v1.0.74', '1.0.74', ['amd64.deb', 'aarch64.dmg'], { prerelease: true });
  const notUploaded = release('v1.0.75', '1.0.75', ['amd64.deb', 'aarch64.dmg']);
  const wrongVersion = release('v1.0.76', '1.0.77', ['amd64.deb', 'aarch64.dmg']);
  const wrongUrl = release('v1.0.78', '1.0.78', ['amd64.deb', 'aarch64.dmg']);
  for (const invalid of [draft, preview, notUploaded, wrongVersion, wrongUrl]) {
    invalid.assets.forEach((asset) => { asset.download_count = 100; });
  }
  notUploaded.assets.forEach((asset) => { asset.state = 'new'; });
  wrongUrl.assets.forEach((asset) => { asset.browser_download_url = 'https://example.invalid/asset'; });
  const assets = selectDesktopAssets([draft, preview, notUploaded, wrongVersion, wrongUrl, valid]);
  assert.equal(assets['desktop-linux'].totalDownloads, 7);
  assert.equal(assets['desktop-macos'].totalDownloads, 7);
});

test('同版本的正式包和独立内测包分别计数，真正的零次下载保持为零', () => {
  const stable = release('v1.0.72', '1.0.72', ['amd64.deb', 'aarch64.dmg']);
  const beta = release('desktop-beta-20261209', '1.0.72', ['amd64.deb', 'aarch64.dmg'], { prerelease: true });
  stable.assets[1].download_count = 2;
  beta.assets[1].download_count = 3;
  const assets = selectDesktopAssets([beta, stable]);
  assert.equal(assets['desktop-linux'].totalDownloads, 0);
  assert.equal(assets['desktop-macos'].totalDownloads, 5);
  assert.equal(assets['desktop-macos'].tag, 'v1.0.72');
});

test('历史包统计缺失或非法时不展示部分累计，也不影响另一平台', () => {
  for (const invalidCount of [undefined, null, -1, 1.5, '2', Number.MAX_SAFE_INTEGER + 1]) {
    const latest = release('v1.0.72', '1.0.72', ['amd64.deb', 'aarch64.dmg']);
    const older = release('v1.0.71', '1.0.71', ['amd64.deb', 'aarch64.dmg']);
    latest.assets.forEach((asset) => { asset.download_count = 1; });
    older.assets[0].download_count = invalidCount;
    older.assets[1].download_count = 2;
    const assets = selectDesktopAssets([latest, older]);
    assert.equal(assets['desktop-linux'].totalDownloads, null);
    assert.equal(assets['desktop-linux'].downloadCount, 1);
    assert.equal(assets['desktop-macos'].totalDownloads, 3);
  }
});

test('累计下载同时覆盖新仓库和旧仓库历史，更新器附件不重复计入', () => {
  const current = release('v1.0.89', '1.0.89', ['x64-setup.exe', 'latest.json'], { repo: 'AnhePlayer-Desktop' });
  const legacy = release('v1.0.88', '1.0.88', ['x64-setup.exe', 'x64-setup.exe.sig'], { repo: 'AnhePlayer' });
  current.assets[0].download_count = 2;
  current.assets[1].download_count = 7;
  legacy.assets[0].download_count = 4000;
  legacy.assets[1].download_count = 9;
  const stats = collectDownloadStats([current], [legacy]);
  assert.equal(stats.totalDownloads, 4002);
  assert.equal(stats.updaterDownloads, 16);
});

test('合并新旧仓库的历代安装包下载量，下载链接仍指向新仓库', () => {
  const current = release('v1.0.89', '1.0.89', ['amd64.deb', 'aarch64.dmg'], { repo: 'AnhePlayer-Desktop' });
  const legacy = release('v1.0.88', '1.0.88', ['amd64.deb', 'aarch64.dmg'], { repo: 'AnhePlayer' });
  current.assets.forEach((asset) => { asset.download_count = 2; });
  legacy.assets.forEach((asset) => { asset.download_count = 70; });
  const assets = selectDesktopAssets([current, legacy]);
  assert.equal(assets['desktop-linux'].totalDownloads, 72);
  assert.equal(assets['desktop-macos'].totalDownloads, 72);
  assert.match(assets['desktop-linux'].downloadUrl, /AnhePlayer-Desktop/);
  assert.match(assets['desktop-macos'].downloadUrl, /AnhePlayer-Desktop/);
});

test('同版本跨仓库时优先新仓库下载链接，次数仍合并', () => {
  const current = release('v1.0.89', '1.0.89', ['amd64.deb'], { repo: 'AnhePlayer-Desktop' });
  const legacy = release('v1.0.89', '1.0.89', ['amd64.deb'], { repo: 'AnhePlayer' });
  current.assets[0].download_count = 2;
  legacy.assets[0].download_count = 4;
  const asset = selectDesktopAssets([legacy, current])['desktop-linux'];
  assert.equal(asset.totalDownloads, 6);
  assert.match(asset.downloadUrl, /AnhePlayer-Desktop/);
});

test('macOS Apple Silicon 与 Intel 双架构分别选择并独立统计', () => {
  const latest = release('v1.1.19', '1.1.19', ['amd64.deb', 'aarch64.dmg', 'x64.dmg']);
  const older = release('v1.1.18', '1.1.18', ['amd64.deb', 'aarch64.dmg']);
  latest.assets[1].download_count = 5;
  latest.assets[2].download_count = 3;
  older.assets[1].download_count = 10;
  const assets = selectDesktopAssets([older, latest]);
  assert.equal(assets['desktop-macos'].name, 'AnhePlayer_1.1.19_aarch64.dmg');
  assert.equal(assets['desktop-macos'].totalDownloads, 15);
  assert.equal(assets['desktop-macos-intel'].name, 'AnhePlayer_1.1.19_x64.dmg');
  assert.equal(assets['desktop-macos-intel'].totalDownloads, 3);
  assert.equal(assets['desktop-macos-intel'].downloadUrl, latest.assets[2].browser_download_url);
});
