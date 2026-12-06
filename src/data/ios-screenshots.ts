import search from "@/assets/screenshots/ios/search.jpg";
import charts from "@/assets/screenshots/ios/charts.jpg";
import playlists from "@/assets/screenshots/ios/popular-playlists.jpg";
import radio from "@/assets/screenshots/ios/radio.jpg";
import player from "@/assets/screenshots/ios/player.jpg";
import effects from "@/assets/screenshots/ios/effects.jpg";
import queue from "@/assets/screenshots/ios/queue.jpg";
import playlistImport from "@/assets/screenshots/ios/playlist-import.jpg";

// 固定截图的来源版本，与实时更新的下载版本分开，避免新包发布后误标旧图。
export const IOS_SCREENSHOT_VERSION = "0.1.20";
export const IOS_SCREENSHOT_ENVIRONMENT = "iOS 26.5 模拟器";
export const IOS_HERO_PLAYER = player;
export const IOS_HERO_SEARCH = search;

export const IOS_SCREENSHOTS = [
  {
    image: search,
    title: "本地与在线，一处搜索",
    desc: "歌曲与歌单分开检索，按平台浏览结果；图中为酷狗实际搜索结果。",
    alt: "AnhePlayer iOS 搜索页：本地与在线分区、平台切换及酷狗歌曲结果",
  },
  {
    image: charts,
    title: "发现公开排行榜",
    desc: "切换平台，查看公开榜单与曲目；浏览发现不打断当前播放队列。",
    alt: "AnhePlayer iOS 排行榜页：酷狗飙升榜、TOP500 和其他公开榜单",
  },
  {
    image: playlists,
    title: "从热门歌单找灵感",
    desc: "按分类浏览公开歌单，打开详情后可播放或导入已加载的歌曲。",
    alt: "AnhePlayer iOS 热门歌单页：酷狗歌单封面、分类和歌单列表",
  },
  {
    image: radio,
    title: "随手打开在线电台",
    desc: "网络台、地区分类与收藏入口集中展示；收听不需要洛雪音源。",
    alt: "AnhePlayer iOS 电台首页：网络台卡片、国内广播与地区入口",
  },
  {
    image: player,
    title: "专注音乐的播放页",
    desc: "播放进度、切歌与常用工具触手可及；图中播放的是内置离线样曲。",
    alt: "AnhePlayer iOS 全屏播放器：离线样曲《晨光》、播放进度与控制按钮",
  },
  {
    image: effects,
    title: "调出喜欢的声音",
    desc: "十段均衡器与音效预设，区分实际生效和原声旁路；图中为兼容样曲。",
    alt: "AnhePlayer iOS 音效页：已生效提示、均衡器开关及音效预设",
  },
  {
    image: queue,
    title: "掌握接下来的播放",
    desc: "切换播放模式、搜索队列、编辑排序与多选，保留每个队列条目的顺序。",
    alt: "AnhePlayer iOS 播放队列：播放模式、队列搜索和两段离线样曲",
  },
  {
    image: playlistImport,
    title: "让歌单跟着你走",
    desc: "支持平台链接、洛雪歌单文件与本地 M3U；预览确认后再写入本机歌单。",
    alt: "AnhePlayer iOS 导入歌单页：平台链接、洛雪文件和本地 M3U 三种入口",
  },
];
