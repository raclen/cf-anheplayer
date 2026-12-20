# cf-anheplayer

AnhePlayer 系列的[官方网站](https://anhe-player.loc.cc)，提供客户端介绍、安装包下载和洛雪音源可用性监测，独立部署在 Cloudflare Pages。


## 站点入口与系统要求

| 页面 | 系统要求与下载说明 |
| --- | --- |
| [Windows 桌面端](https://anhe-player.loc.cc/?desktop=1#download) | Windows 10 / 11 x64 正式版，提供 `.exe` 和 `.msi`。 |
| [Linux 桌面内测](https://anhe-player.loc.cc/?desktop=1#desktop-linux) | Ubuntu 24.04 x64（amd64），提供 `.deb`。Wayland 下桌面歌词以普通窗口显示，不支持固定位置、置顶或鼠标穿透。 |
| [macOS 桌面内测](https://anhe-player.loc.cc/?desktop=1#desktop-macos) | macOS 14+、Apple Silicon，提供 `.dmg`。不支持 Intel Mac；安装包只有 ad-hoc 签名，未经 Apple 公证。 |
| [Android 移动端](https://anhe-player.loc.cc/mobile/) | Android 7.0+，提供 `arm64-v8a` 和 `armeabi-v7a` 的 APK。 |
| [iOS 介绍与内测](https://anhe-player.loc.cc/ios/) | iOS 16+，提供界面截图、未签名 IPA 和侧载指引。未上架 App Store，需通过 Windows 或 Mac 签名侧载，不能用 Safari 直接安装。 |
| [风宝音乐下载器](https://anhe-player.loc.cc/downloader/) | Windows 10 / 11，提供单文件 `.exe`，支持多源检索和带封面、歌词的 MP3 导出。 |
| [洛雪音源状态](https://anhe-player.loc.cc/sources/) | 查看定时检测结果，复制或下载音源脚本。 |

Linux 和 macOS 软件仍为内测，首次安装请下载对应系统和架构的安装包。当前发布版本、文件大小和可用的 SHA-256 请以对应下载页为准。

## 下载统计

- 各平台的下载信息在构建时从 GitHub Releases 获取；Windows、Android、iOS 和下载器页面也会尝试在浏览器里同步。Linux 和 macOS 分别选择版本号最高的已上传对应架构安装包，来源可以是正式发布标签或桌面内测标签；Windows 只选择正式版。
- 产品页首屏显示各版本安装包的累计次数。桌面端累计值包含 Windows 和桌面内测包，iOS 首屏与下载区均显示 IPA 累计次数。Linux 和 macOS 卡片分别显示历代对应架构 `.deb` 和 `.dmg` 安装包的**累计下载次数**，包含正式发布标签和桌面内测标签，下载链接仍指向最新安装包。
- 次数以 GitHub Release 的 `download_count` 为准，不代表独立用户数或安装量，不计入 `.sig`、`latest.json` 等更新器附属文件。数据由构建期同步及 GitHub Actions 定时任务更新，不是实时计数。

## 技术栈

- Astro 6（纯静态输出）
- 原生 CSS（`src/styles/global.css` 提供设计 token 与通用组件）
- Cloudflare Pages

## 本地开发

环境要求：Node.js 22.12+、pnpm。

```bash
pnpm install
pnpm dev
```

默认访问 `http://localhost:4321`。

```bash
pnpm build     # 构建到 dist/
pnpm preview   # 预览构建产物
```

## 洛雪音源状态监测

`/sources` 页面展示每条洛雪自定义音源的可用性，检测结果计划每 4 小时刷新一次。

- `sources/优质`、`sources/一般` 由 [上游洛雪音源 Release](https://github.com/guoyue2010/lxmusic-/releases/) 自动更新，只镜像这两个目录直属的 `.js` 文件（含上游新增、修改和删除），不改 `sources/标准`。
- 在线音源清单 `sources/remote.json` 由 [lxmusic.app/sources](https://lxmusic.app/sources) 页面同步（`url` 直链 + `mirror` 镜像，含新增、修改和删除）。脚本只接受 `raw.githubusercontent.com` 原始链接与 `ghproxy.net` 加速链接配对、ID 为路径末段的条目；已有条目的中文显示名与自定义字段保留。上游页面读取或解析失败时本轮不提交，保留原有数据。每轮检测会先下载最新脚本再测试。
- `scripts/check-sources.mjs` 在模拟的洛雪运行环境中加载音源，对每个平台请求固定测试歌曲的播放地址，并读取音频字节校验真实拉流；对拒绝 Range 的网关回退普通 GET，不会关闭拉流校验。
- 检测只覆盖音源自身接口，不包含 AnhePlayer 的内置解析或跨音源兜底。例如播放器可能在网易平台直接使用官方外链，此时成功播放不代表所选自定义音源接口通过。页面将失败状态显示为“检测未通过”，错误信息区分 HTTP 状态、网络失败与非音频响应；固定样本结果不能替代客户端实际试听。
- 结果同时写入 `src/data/sources-status.json`（构建时渲染页面）和 `public/sources-status.json`（线上 JSON 接口）。
- 构建时将本地音源复制、在线音源下载到 `public/sources/`。复制或下载优先使用本站链接，在线脚本未下载成功时回退到原始地址或镜像。
- 检测由 us-gcp 上的 systemd timer 每 4 小时调 `workflow_dispatch` API 触发 `.github/workflows/check-sources.yml`，也可在 Actions 页手动运行。GitHub 自带的 `schedule` 高峰期会被延迟甚至丢弃（实测命中率约 44%），因此不再使用。它用 `sources/lxmusic-release.json` 记录上次同步的标签和 ZIP SHA-256，未变化时不下载 ZIP，仍照常检测现有音源。
- 发现更新后，先校验 ZIP（兼容 GBK 中文文件名），再检测更新后的音源。独立的发布任务把音源和检测结果一并提交到 `main`，Cloudflare Pages 随之重新构建。上游下载或校验失败时，本轮不提交，保留原有线上数据。
- 上游标签与 ZIP 资产名不一致时，以唯一的 ZIP 资产名及其包内顶层目录为准（例如标签 `V120609` 对应 `V261209.zip`）。任一任务失败后，`notify` 任务会通过 Resend 发送告警邮件，未配置时回退 163 SMTP；凭据来自仓库 Secrets `RESEND_API_KEY` 或 `SMTP_163_TOKEN`。

```bash
# 预览上游同步差异，不写入文件（使用 Python 3.12，与 Actions 一致）
python -B -X utf8 scripts/sync_lxmusic_release.py --dry-run
python -B -X utf8 scripts/sync_lxmusic_app_remote.py --dry-run

# 自动同步回归（本地模拟 Release / 页面和 ZIP，不访问网络）
python -B -X utf8 -m unittest discover -s scripts -p test_sync_lxmusic_release.py
python -B -X utf8 -m unittest discover -s scripts -p test_sync_lxmusic_app_remote.py

# 检测全部音源（本地 + 在线）
pnpm sources:check

# 只检测文件名或在线音源 ID 包含关键字的项目，保留其他既有结果
node scripts/check-sources.mjs --only fish

# 只复测 remote.json 中的在线音源，保留本地音源的既有结果
node scripts/check-sources.mjs --remote-only

# 检测器契约与音频校验回归（非 UI 测试）
node --test scripts/lib/lx-sandbox.test.mjs scripts/check-sources.test.mjs
```

在线音源清单示例（`sources/remote.json`）：

```json
[
  {
    "id": "fish",
    "title": "fish_music",
    "category": "在线",
    "url": "https://raw.githubusercontent.com/tfappstore/lx-music-source/main/fish/latest.js",
    "mirror": "https://ghproxy.net/raw.githubusercontent.com/tfappstore/lx-music-source/main/fish/latest.js",
    "homepage": "https://lxmusic.app/sources"
  }
]
```

只有发布任务申请 `contents: write`，使用 Actions 自带的 `GITHUB_TOKEN`，无需另配密钥。如果推送被拒绝，检查仓库的 Actions 权限和 `main` 的分支规则；任务不会强推。

## 部署到 Cloudflare Pages

在 Cloudflare Pages 中新建项目并连接本仓库，构建配置：

- Framework preset：`Astro`
- Build command：`pnpm build`
- Output directory：`dist`
- Root directory：`/`
- Node version：`22`（至少 22.12）

部署完成后，在项目的 **Custom domains** 中添加 `anhe-player.loc.cc`，并按提示配置 DNS。

## 目录结构

```text
cf-anheplayer/
├── .github/workflows/      音源定时检测任务
├── public/
│   ├── logo.png            站点图标（apple-touch-icon.png 供 iOS 主屏使用）
│   ├── og-image.png        站点通用社交分享图（1200×630，由 scripts/generate-og.mjs 生成）
│   ├── og/                 产品页与音源状态页的分享图
│   ├── promo/              社区推广文的固定外链截图与正文（勿改文件名）
│   ├── robots.txt
│   └── sources-status.json 音源检测结果（供外部读取）
├── scripts/
│   ├── check-sources.mjs   音源可用性检测
│   ├── sync-sources.mjs    从本地目录同步音源
│   ├── sync_lxmusic_app_remote.py 从 lxmusic.app/sources 页面同步在线音源清单
│   ├── generate-og.mjs     生成社交分享图与 apple-touch-icon
│   └── lib/                构建数据准备与洛雪运行环境模拟
├── sources/                洛雪自定义音源（优质 / 一般 / remote.json 在线清单）
├── src/
│   ├── assets/screenshots/ 界面截图（桌面端、Android、iOS、下载器）
│   ├── components/         页面区块组件（Nav, Hero, Features, FamilySection, Footer 等）
│   ├── data/               功能列表、安装包配置、Release 缓存与音源检测结果
│   ├── layouts/            页面骨架与 meta 标签
│   ├── pages/
│   │   ├── index.astro      Windows 正式版、Linux / macOS 内测下载页
│   │   ├── mobile.astro     Android 介绍与下载页
│   │   ├── ios.astro        iOS 介绍、IPA 下载与侧载指引
│   │   ├── downloader.astro 风宝音乐下载器宣传与下载页
│   │   ├── sources.astro    音源状态页
│   │   ├── llms.txt.ts      AI 站点索引（llms.txt 规范）
│   │   ├── llms-full.txt.ts 站点全文纯文本，供 AI 检索
│   │   └── 404.astro        未匹配路径的静态 404 页（noindex）
│   ├── styles/global.css   全局样式
│   └── utils/url.ts        站点绝对地址与 canonical 拼接工具
├── astro.config.mjs
└── package.json
```

## 维护提示

- 调整 Windows 安装包匹配或兜底版本：改 `src/data/platforms.ts` 的 `PLATFORMS` 与 `FALLBACK_VERSION`。
- Linux / macOS 版本与文件信息由 `scripts/lib/prepare-releases.mjs` 自动同步；`src/data/platforms.ts` 保留系统要求、安装说明和无缓存时的旧内测包兜底。
- 调整 Android、iOS 或下载器的兜底下载配置与功能列表：分别改 `src/data/mobile.ts`、`src/data/ios.ts`、`src/data/downloader.ts`。
- PC 功能卡片文案：改 `src/data/features.ts`。
- 手动检查上游音源：在 GitHub **Actions → 洛雪音源状态检测 → Run workflow** 选 `main`。本地仍可用 `scripts/sync-sources.mjs` 从目录导入，注意它的 `--clean` 会扫描整个 `sources/`，可能删除非上游管理的音源，不用于自动同步。
- 在线音源清单由 GitHub Actions 按 [lxmusic.app/sources](https://lxmusic.app/sources) 自动同步；手工改动会在下一轮被覆盖。上游页面新增或移除音源时，脚本按条目 ID 自动增删；本地离线预览可用 `python -B -X utf8 scripts/sync_lxmusic_app_remote.py --dry-run --page-file <页面 HTML 路径>`。
- 手动刷新版本与统计：运行 `pnpm releases:sync`，结果写入 `src/data/releases-cache.json`。构建与开发启动时也会执行同一脚本；上面那轮每 4 小时的检测同时同步并提交缓存。Cloudflare Pages 可配置 `GITHUB_TOKEN` 或 `GH_TOKEN` 以减少限流。
- 调整测试歌曲：改 `scripts/check-sources.mjs` 顶部的 `TEST_SONGS`。
- 站点域名变化时，同步修改 `astro.config.mjs` 的 `site` 与 `public/robots.txt` 的 Sitemap 地址。
- 改分享图文案或配色：改 `scripts/generate-og.mjs` 的 `PAGES` 后运行 `node scripts/generate-og.mjs`，产物直接落在 `public/og/` 与 `public/og-image.png`。
- 主动推送收录（IndexNow）：`pnpm seo:ping` 会提交首页、Android、iOS、下载器和音源状态页；`public/<key>.txt` 是所有权校验文件，改名时需同步改 `scripts/ping-indexnow.mjs` 的 `KEY`。
- AI 检索：`public/robots.txt` 显式允许 GPTBot / ClaudeBot / PerplexityBot / Google-Extended / Bytespider 等；`src/pages/llms.txt.ts` 与 `llms-full.txt.ts` 在构建时按数据生成站点索引与全文，问答文案统一维护在 `src/data/faq.ts`（页面可见区块、FAQPage 结构化数据、llms.txt 三处同源）。
- 国内引擎（百度 / 搜狗 / 360）需要各自平台账号，首次上线后在站长后台手动提交 `https://anhe-player.loc.cc/sitemap-index.xml` 即可。
- 社区推广文在 `public/promo/article.md`，配图在同目录。文件名就是外链路径（`https://anhe-player.cc.cd/promo/文件名`），改名会让已发出的帖子裂图。

## 致谢

本站收录的部分洛雪音源来自 [guoyue2010/lxmusic- 的 GitHub Releases](https://github.com/guoyue2010/lxmusic-/releases/)。感谢 **guoyue2010** 的整理与分享，也感谢各位音源作者的贡献！
