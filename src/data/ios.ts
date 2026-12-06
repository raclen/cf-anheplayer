// 安禾播放器 iOS 端 (AnhePlayer-iOS) 常量与元数据配置

export const IOS_OWNER = "raclen";
export const IOS_REPO = "AnhePlayer-iOS";
export const IOS_REPO_URL = `https://github.com/${IOS_OWNER}/${IOS_REPO}`;
export const IOS_RELEASES_URL = `${IOS_REPO_URL}/releases`;
export const IOS_RELEASES_LATEST_URL = `${IOS_RELEASES_URL}/latest`;
export const IOS_LATEST_API = `https://api.github.com/repos/${IOS_OWNER}/${IOS_REPO}/releases/latest`;

/** API 不可用时的兜底版本与下载直链 */
export const IOS_FALLBACK_VERSION = "0.1.20";
export const IOS_FALLBACK_FILE = `AnhePlayer-iOS-v${IOS_FALLBACK_VERSION}-unsigned.ipa`;
export const IOS_FALLBACK_URL = `${IOS_REPO_URL}/releases/download/v${IOS_FALLBACK_VERSION}/${IOS_FALLBACK_FILE}`;

export interface IosFeature {
  icon: string;
  title: string;
  desc: string;
}

export const IOS_FEATURES: IosFeature[] = [
  {
    icon: "native",
    title: "原生 Swift 客户端 · iOS 16+",
    desc: "SwiftUI 与系统 AVQueuePlayer 构建，无需第三方 Swift 包或 CocoaPods。iOS 26 使用 Liquid Glass，旧系统沿用系统模糊材质。",
  },
  {
    icon: "source",
    title: "洛雪音源本地与链接导入",
    desc: "从「文件」或可信 HTTPS 直链导入 .js，最多管理 8 个已验证音源。播放与下载音质独立设置，实际音质取决于曲目与脚本共同支持的档位。",
  },
  {
    icon: "discover",
    title: "多平台搜歌、榜单与在线电台",
    desc: "本地与在线分区搜索，浏览公开榜单和热门歌单；国内广播与网络台不依赖洛雪。在线目录和直播可用性取决于平台及网络环境。",
  },
  {
    icon: "library",
    title: "本地曲库与单曲离线下载",
    desc: "支持导入 MP3、M4A、FLAC 本地音频与文件夹（含内嵌 / LRC 歌词与封面），在线歌曲支持单曲离线保存与独立管理。",
  },
  {
    icon: "sync",
    title: "跨端 WebDAV 歌单同步",
    desc: "与桌面端、Android 端共用 WebDAV 备份格式，合并歌单及受支持的在线歌曲、旧电台收藏。音频与本地曲目不参与同步，凭据只存本机钥匙串。",
  },
  {
    icon: "effects",
    title: "十段均衡器与音效预设",
    desc: "预设、自定义频段与预增益按需开启，不重建播放队列。兼容音轨才应用处理，HLS、受保护或不支持的内容使用原声旁路。",
  },
  {
    icon: "queue",
    title: "播放队列与睡眠定时",
    desc: "顺序、列表循环、单曲循环和随机模式，支持搜索、排序与多选。可按分钟或曲终暂停；重启恢复队列和进度，但不会自动出声。",
  },
  {
    icon: "playlist",
    title: "歌单导入与网易云推荐",
    desc: "导入公开平台链接、洛雪歌单文件或本地 M3U。网易云推荐需要本人授权，播放仍依赖兼容音源；账号不用于绕过歌曲权限。",
  },
  {
    icon: "sideload",
    title: "GitHub Releases 持续迭代内测",
    desc: "当前处于快速开发与内测阶段，已提供未签名 .ipa 安装包，可通过 Sideloadly 或 AltStore Classic 侧载体验；欢迎加群反馈建议。",
  },
];

export const IOS_GUIDE_STEPS = [
  {
    step: "01",
    title: "下载未签名 .ipa 测试包",
    desc: "点击本页「国内高速下载」或「GitHub 官方直链」获取最新 .ipa 文件（请勿解压，也不要直接在 Safari 中打开安装）。",
  },
  {
    step: "02",
    title: "通过 Sideloadly / AltStore 侧载",
    desc: "使用 Windows / Mac 上的 Sideloadly 或已配置好的 AltStore Classic，连接 iPhone 并用自己的 Apple 账号在本机完成签名安装。",
  },
  {
    step: "03",
    title: "按提示启用并定期续签",
    desc: "按提示启用「设置 → 隐私与安全性 → 开发者模式」并重启，必要时在「通用 → VPN 与设备管理」信任自己的开发者身份。免费账号签名通常 7 天到期，需定期续签。",
  },
];
