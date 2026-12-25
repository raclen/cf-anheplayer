// GitHub 仓库与 Release 相关常量 + Windows 安装包元数据。
// 下载逻辑（Hero / Download 组件的客户端脚本）会读取这些匹配规则，
// 从 GitHub Releases API 动态定位最新安装包。
// 新增/调整安装包时，只改这里，无需动模板。

export const GITHUB_OWNER = "raclen";
// 桌面端已迁移到独立仓库；旧 raclen/AnhePlayer 仅保留历史 Release
export const GITHUB_REPO = "AnhePlayer-Desktop";
export const GITHUB_REPO_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}`;
export const RELEASES_URL = `${GITHUB_REPO_URL}/releases`;
export const RELEASES_LATEST_URL = `${RELEASES_URL}/latest`;
export const LATEST_API = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;
export const TAURI_URL = "https://v2.tauri.app/";
export const QQ_GROUP = "5128608";

/** API 不可用（限流/断网）时的兜底版本与直链所基于的版本号。 */
export const FALLBACK_VERSION = "1.0.30";

export type IconKey = "windows";

export interface PlatformAsset {
  /** 唯一 id，也用作 DOM data-key */
  id: string;
  /** 展示名 */
  label: string;
  /** 类型/适用说明 */
  note: string;
  /** 是否为推荐首选 */
  recommended?: boolean;
  /** 兜底直链使用的完整文件名（版本号之前的 AnhePlayer_ 前缀之后部分） */
  file: string;
}

export interface OsGroup {
  label: string;
  icon: IconKey;
}

// 当前版本仅提供 Windows 10 / 11 安装包（NSIS .exe 与 MSI）。
export const OS_GROUP: OsGroup = { label: "Windows 10 / 11", icon: "windows" };

export const PLATFORMS: PlatformAsset[] = [
  {
    id: "win-setup",
    label: "安装版",
    note: "推荐 · .exe 一键安装",
    recommended: true,
    file: "x64-setup.exe",
  },
  {
    id: "win-msi",
    label: "MSI 安装包",
    note: "适合批量部署 · .msi",
    file: "x64_en-US.msi",
  },
];

// 只有当同步缓存缺少该架构的安装包时，才回退到对应内置兜底发布。
export const DESKTOP_BETA_TAG = "desktop-beta-20261206";
export const DESKTOP_BETA_PUBLISHED = "2026-12-06";
export const DESKTOP_BETA_PACKAGES = [
  {
    id: "desktop-linux",
    label: "Linux",
    requirement: "Ubuntu 24.04 · x64（amd64）",
    install: "用系统的软件安装器打开 .deb，或在下载目录用 apt 安装。Wayland 下歌词以普通窗口显示，不支持固定位置、置顶或鼠标穿透。",
    variants: [
      {
        assetId: "desktop-linux" as const,
        archLabel: "",
        buttonLabel: "下载 Linux 内测包",
        fallbackTag: DESKTOP_BETA_TAG,
        filename: "AnhePlayer_1.0.62_amd64.deb",
        size: 10802602,
        sha256: "cc940ffee0ef2e4d814cb8a2064672c0b8e140d34bda206d71337fd5f6e6",
      },
    ],
  },
  {
    id: "desktop-macos",
    label: "macOS",
    requirement: "macOS 12+ · Apple Silicon / Intel",
    install: "打开 .dmg，将 AnhePlayer 拖入「应用程序」。未做 Developer ID 签名或 Apple 公证，仅带 ad-hoc 签名；首次打开可能收到系统提示。",
    variants: [
      {
        assetId: "desktop-macos" as const,
        archLabel: "Apple Silicon（M 系列）",
        buttonLabel: "下载 Apple Silicon 版",
        fallbackTag: DESKTOP_BETA_TAG,
        filename: "AnhePlayer_1.0.62_aarch64.dmg",
        size: 11292426,
        sha256: "647a5fc9f20d90cb78600f305e805bfed4348dafa9f6a2eadc2cb758732269c3",
      },
      {
        assetId: "desktop-macos-intel" as const,
        archLabel: "Intel（x64）",
        buttonLabel: "下载 Intel 版",
        fallbackTag: "v1.1.19",
        filename: "AnhePlayer_1.1.19_x64.dmg",
        size: 13523295,
        sha256: null,
      },
    ],
  },
] as const;

export function desktopBetaAssetUrl(filename: string, tag = DESKTOP_BETA_TAG): string {
  return `${RELEASES_URL}/download/${tag}/${encodeURIComponent(filename)}`;
}

/** 构造某安装包在指定版本下的兜底直链（API 失败时使用）。 */
export function fallbackUrl(p: PlatformAsset, version = FALLBACK_VERSION): string {
  return `${GITHUB_REPO_URL}/releases/download/v${version}/AnhePlayer_${version}_${p.file}`;
}
