// 各页面 FAQ 文案：页面可见区块、FAQPage 结构化数据与 llms.txt 共用同一份，避免三处不一致。
import { GITHUB_REPO_URL, QQ_GROUP } from "@/data/platforms";
import { IOS_REPO_URL } from "@/data/ios";
import type { FaqItem } from "@/utils/seo";

/** PC 桌面端（首页） */
export const PC_FAQ: FaqItem[] = [
  {
    q: "AnhePlayer 是免费的吗？",
    a: "是。AnhePlayer 全系列开源免费，无广告、无内购，也不会收集或上传你的个人听歌数据。",
  },
  {
    q: "AnhePlayer 支持洛雪音源吗？",
    a: "支持。在插件管理中导入洛雪 .js 音源脚本或订阅 https 远程链接即可扩展在线音源，并支持多音质切换、音源重定向与播放失败自动换源。",
  },
  {
    q: "AnhePlayer 支持哪些操作系统？",
    a: "PC 桌面端当前提供 Windows 10 / 11 的 x64 安装包；移动端提供 Android 7.0+ APK 与 Windows 轻量音乐下载器；iOS 客户端正在开发中，已提供未签名 .ipa 测试下载并开放加群内测。",
  },
  {
    q: "下载安装包从哪里获取？",
    a: `可在本站下载页获取国内高速镜像或 ${GITHUB_REPO_URL} 的 GitHub Releases 官方直链，版本号与文件大小会随 Release 自动同步。`,
  },
];

/** Android 移动端 */
export const MOBILE_FAQ: FaqItem[] = [
  {
    q: "AnhePlayer 移动端怎么导入洛雪音源？",
    a: "安装后进入「设置 → 洛雪音源」，选择本地 .js 音源文件或粘贴在线链接导入即可；音源只保存在本机，可在本站音源状态页挑选当前可用性较好的音源。",
  },
  {
    q: "32 位老手机可以安装吗？",
    a: "可以。下载页同时提供 ARM64-v8a 主包与 armeabi-v7a 低版本兼容包，功能一致，按设备架构选择即可。",
  },
  {
    q: "移动端支持哪些音效？",
    a: "内置 10 组基于 AutoEQ FixedBandEQ 的硬件级预设曲线，并提供图形化多段均衡器、立体声拓宽与音调倍速微调。",
  },
];

/** 风宝音乐下载器 */
export const DOWNLOADER_FAQ: FaqItem[] = [
  {
    q: "风宝音乐下载器需要安装吗？",
    a: "不需要。下载单个 anhe-downloader.exe 双击即可运行，Windows 10 / 11 已内置 WebView2 运行时，无需额外安装依赖。",
  },
  {
    q: "下载的 MP3 会自动带封面和歌词吗？",
    a: "会。程序自动抓取并内嵌 500×500 APIC 封面、USLT 歌词与 SYLT 滚动歌词，写入标准 ID3v2.3 标签，车载机头与便携播放器均可正常显示。",
  },
  {
    q: "支持哪些音乐平台的搜索与下载？",
    a: "支持 QQ 音乐、网易云、酷我、酷狗四大平台单源检索与全网聚合去重，也可粘贴歌单外链批量解析。",
  },
];

/** iOS 内测版 */
export const IOS_FAQ: FaqItem[] = [
  {
    q: "AnhePlayer iOS 版目前是什么状态？可以下载吗？",
    a: `iOS 版（最低要求 iOS 16）目前正在积极开发中，敬请期待正式版。现在已经可以在本页或 ${IOS_REPO_URL} 的 Releases 下载最新的未签名 .ipa 测试包，也欢迎加入 QQ 群 ${QQ_GROUP} 参与内测与反馈。`,
  },
  {
    q: "下载的 .ipa 为什么不能直接在 Safari 安装？",
    a: "项目暂未上架 App Store，Release 中提供的是未签名 .ipa 包。请使用 Windows / Mac 上的 Sideloadly 或 AltStore Classic，通过 USB 连接 iPhone 并用自己的 Apple 账号在本机完成签名安装。",
  },
  {
    q: "iOS 版支持和桌面端 / Android 端同步歌单吗？",
    a: "支持。在「设置 → 备份与同步」配置 HTTPS WebDAV 后，可与 PC 桌面端及 Android 端共用 AnhePlayer/AnhePlayerBackup.json，实现歌单、在线歌曲收藏与电台收藏同步。",
  },
];

/** 洛雪音源状态监测 */
export const SOURCES_FAQ: FaqItem[] = [
  {
    q: "洛雪音源状态多久更新一次？",
    a: "GitHub Actions 每 4 小时自动加载全部音源，用固定测试歌曲请求各平台播放地址并校验能否真实拉流，结果随本页与公开 JSON 接口同步更新。",
  },
  {
    q: "标记「检测未通过」的音源还能用吗？",
    a: "不一定无法使用。检测只覆盖音源自身接口，不含播放器内置解析与跨音源兜底；固定歌曲的版权、VIP 权限与加密流也会影响结果，请以客户端实际试听为准。",
  },
  {
    q: "检测结果会包含哪些音乐平台？",
    a: "覆盖网易云、QQ 音乐、酷狗、酷我、咪咕等音源脚本内声明的平台；每个平台单独记录耗时与失败原因，未纳入自动检测的平台会标记为「未测」。",
  },
];