// 安禾播放器 iOS 端 (AnhePlayer-iOS) 常量与元数据配置

export const IOS_OWNER = "raclen";
export const IOS_REPO = "AnhePlayer-iOS";
export const IOS_REPO_URL = `https://github.com/${IOS_OWNER}/${IOS_REPO}`;
export const IOS_RELEASES_URL = `${IOS_REPO_URL}/releases`;
export const IOS_RELEASES_LATEST_URL = `${IOS_RELEASES_URL}/latest`;
export const IOS_LATEST_API = `https://api.github.com/repos/${IOS_OWNER}/${IOS_REPO}/releases/latest`;

/** API 不可用时的兜底版本与下载直链 */
export const IOS_FALLBACK_VERSION = "0.1.12";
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
    desc: "纯原生 Swift 架构打造，无需第三方 Swift 包或 CocoaPods；在 iOS 26 上适配系统 Liquid Glass 材质，兼顾轻巧体积与顺滑交互。",
  },
  {
    icon: "source",
    title: "洛雪音源本地与链接导入",
    desc: "支持从系统「文件」导入 .js 脚本或粘贴 HTTPS 订阅链接下载验证，最多管理 8 个已验证音源并随时切换，默认支持最高 FLAC 24-bit。",
  },
  {
    icon: "discover",
    title: "多平台搜歌、榜单与在线电台",
    desc: "支持本地与在线分区搜索、公开歌单导入、排行榜与热门歌单浏览，并内置支持按地区与语言筛选的 HTTPS 在线电台。",
  },
  {
    icon: "library",
    title: "本地曲库与单曲离线下载",
    desc: "支持导入 MP3、M4A、FLAC 本地音频与文件夹（含内嵌 / LRC 歌词与封面），在线歌曲支持单曲离线保存与独立管理。",
  },
  {
    icon: "sync",
    title: "跨端 WebDAV 歌单同步",
    desc: "与桌面端、Android 端共用 AnhePlayer/AnhePlayerBackup.json 规范，支持歌单、收藏与电台收藏双向合并，配置保存在本机钥匙串。",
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
    title: "开启开发者模式并加群内测",
    desc: "按提示在 iOS「设置 → 隐私与安全性 → 开发者模式」启用并信任证书即可体验；免费账号每 7 天续签一次，欢迎加入 QQ 群参与内测交流。",
  },
];
