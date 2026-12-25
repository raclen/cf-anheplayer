import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const DESKTOP_REPOS = ["AnhePlayer-Desktop", "AnhePlayer"];
const REPOS = {
  pc: {
    owner: "raclen",
    // 桌面端已迁移到独立仓库；旧仓库仍保留历史 Release 下载量，统计时需要合并
    repo: "AnhePlayer-Desktop",
    historyRepo: "AnhePlayer",
    defaultVersion: "1.0.30",
  },
  mobile: {
    owner: "raclen",
    repo: "AnhePlayer-Mobile",
    defaultVersion: "2.0.4",
  },
  downloader: {
    owner: "raclen",
    repo: "anhe-downloader",
    defaultVersion: "1.4.0",
  },
  ios: {
    owner: "raclen",
    repo: "AnhePlayer-iOS",
    defaultVersion: "0.1.20",
  },
};

// GitHub Actions 会自动注入 GITHUB_TOKEN；Cloudflare Pages 也可在环境变量里配置。
// 带 token 时匿名限流（60 次/小时/IP）不再生效，避免构建环境共用出口 IP 导致统计长期停在旧值。
const GITHUB_TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "";
const USER_AGENT = "AnhePlayerReleaseSync/1.0";
const TIMEOUT_MS = 10000;
const MAX_PAGES = 10;

const desktopPackages = {
  "desktop-linux": "amd64.deb",
  "desktop-macos": "aarch64.dmg",
  "desktop-macos-intel": "x64.dmg",
};
const versionParts = (version) => version.split(".").map(Number);

function newerDesktopAsset(candidate, previous) {
  if (!previous) return true;
  const older = versionParts(previous.version);
  const newer = versionParts(candidate.version);
  for (let i = 0; i < newer.length; i++) {
    if (newer[i] !== older[i]) return newer[i] > older[i];
  }
  // 同版本优先用稳定标签，仍由网站标注 Linux/macOS 内测。
  if (candidate.prerelease !== previous.prerelease) return !candidate.prerelease;
  // 同版本同类型优先保留新仓库的下载链接，旧仓库只补充历史次数。
  const candidateRepo = DESKTOP_REPOS.indexOf(candidate.repo);
  const previousRepo = DESKTOP_REPOS.indexOf(previous.repo);
  return candidateRepo >= 0 && previousRepo >= 0 && candidateRepo < previousRepo;
}

function uploadedAsset(asset, tag, name, repos = [DESKTOP_REPOS[0]]) {
  const expected = repos.map((repo) =>
    `https://github.com/raclen/${repo}/releases/download/${tag}/${name}`);
  return asset?.state === "uploaded" && asset.name === name && expected.includes(asset.browser_download_url) &&
    Number.isSafeInteger(asset.size) && asset.size > 0;
}

export function selectDesktopAssets(releases, repos = DESKTOP_REPOS) {
  const selected = {};
  const totalDownloads = Object.fromEntries(Object.keys(desktopPackages).map((id) => [id, 0]));
  for (const release of releases) {
    const tag = release.tag_name || "";
    const beta = release.prerelease && /^desktop-beta-\d{8}$/.test(tag);
    const stableVersion = !release.prerelease && /^v(\d+\.\d+\.\d+)$/.exec(tag)?.[1];
    if (release.draft || !beta && !stableVersion) continue;
    for (const [id, suffix] of Object.entries(desktopPackages)) {
      for (const asset of release.assets || []) {
        const version = /^AnhePlayer_(\d+\.\d+\.\d+)_/.exec(asset?.name)?.[1];
        if (!version || stableVersion && version !== stableVersion ||
            !uploadedAsset(asset, tag, `AnhePlayer_${version}_${suffix}`, repos)) continue;
        const candidate = {
          tag, version, repo: release.repo, prerelease: !!release.prerelease,
          publishedAt: release.published_at,
          name: asset.name,
          size: asset.size,
          downloadUrl: asset.browser_download_url,
          downloadCount: Number.isSafeInteger(asset.download_count) && asset.download_count >= 0 ? asset.download_count : null,
          sha256: /^sha256:[\da-f]{64}$/i.test(asset.digest ?? "") ? asset.digest.slice(7).toLowerCase() : null,
        };
        // 累计历代对应架构的安装包；任何包缺少统计时都不把部分合计冒充完整累计值。
        totalDownloads[id] = totalDownloads[id] === null || candidate.downloadCount === null
          ? null : totalDownloads[id] + candidate.downloadCount;
        if (newerDesktopAsset(candidate, selected[id])) selected[id] = candidate;
      }
    }
  }
  for (const [id, asset] of Object.entries(selected)) {
    asset.totalDownloads = totalDownloads[id];
  }
  return selected;
}

function selectWindowsRelease(releases) {
  return releases.find((release) => {
    const version = /^v(\d+\.\d+\.\d+)$/.exec(release.tag_name)?.[1];
    return !release.draft && !release.prerelease && version &&
      ["x64-setup.exe", "x64_en-US.msi"].every((suffix) => (release.assets || []).some((asset) =>
        uploadedAsset(asset, release.tag_name, `AnhePlayer_${version}_${suffix}`)));
  });
}

// 更新器附属文件（签名文件、latest.json 等）不计入用户可见的下载次数
function isUpdaterArtifact(name) {
  return !name || name.endsWith(".sig") || name.endsWith(".json");
}

async function fetchRepoReleases(owner, repo) {
  const headers = {
    "User-Agent": USER_AGENT,
    Accept: "application/vnd.github+json",
  };
  if (GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${GITHUB_TOKEN}`;
  }

  const releases = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const url = `https://api.github.com/repos/${owner}/${repo}/releases?per_page=100&page=${page}`;
    const res = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      throw new Error(`GitHub API HTTP ${res.status}`);
    }
    const data = await res.json();
    if (!Array.isArray(data) || data.length === 0) break;
    releases.push(...data);
    // 不足一页说明已经取完
    if (data.length < 100) break;
  }
  return releases;
}

// 汇总新旧仓库的历代安装包下载量；更新器附属文件单独统计，不对外展示
export function collectDownloadStats(releases, historyReleases = [], includeDesktopBeta = false) {
  const stats = { totalDownloads: 0, updaterDownloads: 0, desktopBetaDownloads: {} };
  for (const rel of [...releases, ...historyReleases]) {
    if (rel.draft || !Array.isArray(rel.assets)) continue;
    // 内测不走最新正式版；按发布标签和文件名记录，避免混用其他安装包的次数。
    const isDesktopBeta = includeDesktopBeta && rel.prerelease && rel.tag_name?.startsWith("desktop-beta-");
    const betaDownloads = isDesktopBeta ? (stats.desktopBetaDownloads[rel.tag_name] = {}) : null;
    for (const asset of rel.assets) {
      const count = asset.download_count || 0;
      if (isUpdaterArtifact(asset.name)) {
        stats.updaterDownloads += count;
      } else {
        stats.totalDownloads += count;
        if (betaDownloads && asset.state === "uploaded" && Number.isSafeInteger(asset.download_count) && count >= 0) {
          betaDownloads[asset.name] = (betaDownloads[asset.name] ?? 0) + count;
        }
      }
    }
  }
  return stats;
}

export async function prepareReleases(root) {
  const cachePath = path.join(root, "src", "data", "releases-cache.json");
  let existing = null;
  if (existsSync(cachePath)) {
    try {
      existing = JSON.parse(await fs.readFile(cachePath, "utf8"));
    } catch {
      existing = null;
    }
  }

  const result = {
    ...existing,
    // 放在展开之后，确保 updatedAt 真正反映最后一次数据变更时间
    updatedAt: new Date().toISOString(),
  };

  for (const [key, config] of Object.entries(REPOS)) {
    try {
      console.log(`[releases] 正在同步 ${config.owner}/${config.repo} releases...`);
      const releases = await fetchRepoReleases(config.owner, config.repo);
      if (!Array.isArray(releases) || releases.length === 0) {
        console.warn(`[releases] ${config.repo} 返回空 releases 列表，使用旧缓存`);
        continue;
      }

      const historyReleases = config.historyRepo
        ? await fetchRepoReleases(config.owner, config.historyRepo)
        : [];
      if (config.historyRepo && (!Array.isArray(historyReleases) || historyReleases.length === 0)) {
        throw new Error(`${config.historyRepo} 返回空 releases 列表`);
      }

      // 汇总历史所有正式版本的安装包下载量；桌面端同时合并旧仓库，下载链接仍取新仓库。
      const { totalDownloads, updaterDownloads, desktopBetaDownloads } = collectDownloadStats(
        releases,
        historyReleases,
        key === "pc"
      );
      const allReleases = config.historyRepo
        ? [
            ...releases.map((r) => ({ ...r, repo: config.repo })),
            ...historyReleases.map((r) => ({ ...r, repo: config.historyRepo })),
          ]
        : releases;

      // 获取最新非 draft 的 release（优先非 prerelease）
      const latestRelease = key === "pc" ? selectWindowsRelease(releases) :
        (releases.find((r) => !r.draft && !r.prerelease) || releases.find((r) => !r.draft));
      if (!latestRelease) throw new Error("没有找到可用的发布资产");

      const tag = latestRelease.tag_name || `v${config.defaultVersion}`;
      const version = tag.replace(/^v/, "");

      const assets = (latestRelease.assets || []).filter((a) => a.state === "uploaded").map((a) => ({
        name: a.name,
        size: a.size,
        downloadUrl: a.browser_download_url,
        downloadCount: a.download_count,
      }));

      result[key] = {
        repo: `${config.owner}/${config.repo}`,
        ...(config.historyRepo ? { historyRepo: `${config.owner}/${config.historyRepo}` } : {}),
        tag,
        version,
        publishedAt: latestRelease.published_at || latestRelease.created_at,
        totalDownloads,
        assets,
        ...(key === "pc"
          ? { desktopBetaDownloads, desktopBetaAssets: selectDesktopAssets(allReleases) }
          : {}),
      };
      console.log(
        `[releases] ${key} 同步成功: ${tag}, 全版本安装包累计下载量: ${totalDownloads}${config.historyRepo ? `（含 ${config.historyRepo} 历史下载）` : ""}（更新器附属文件 ${updaterDownloads} 次未计入）, assets 数量: ${assets.length}`
      );
    } catch (err) {
      console.warn(
        `[releases] 同步 ${config.repo} 失败 (${err.message})，保留现有缓存或使用默认值`
      );
      if (!result[key]) {
        result[key] = {
          repo: `${config.owner}/${config.repo}`,
          tag: `v${config.defaultVersion}`,
          version: config.defaultVersion,
          totalDownloads: 0,
          assets: [],
        };
      }
    }
  }

  // 只有实际数据变化时才重写文件，避免 updatedAt 每轮构建都产生无意义改动
  const comparable = (value) =>
    value ? JSON.stringify({ ...value, updatedAt: "" }) : "";
  if (!existing || comparable(result) !== comparable(existing)) {
    await fs.writeFile(cachePath, JSON.stringify(result, null, 2), "utf8");
    console.log(`[releases] 已写入最新 Release 缓存: ${cachePath}`);
  } else {
    console.log("[releases] Release 数据无变化，保留现有缓存");
  }
}
