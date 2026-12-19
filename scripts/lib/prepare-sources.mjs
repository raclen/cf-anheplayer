/**
 * 构建/开发前准备 public/sources/：
 *   把仓库里的本地音源复制到 public/sources/，让复制与下载链接走本站域名
 *
 * 对外文件名统一使用 ASCII 的 id（本地音源为 sha1(相对路径) 前 10 位，与检测脚本一致），
 * 避免中文、空格、括号等字符在 URL、CDN、音乐 App 里出现编码兼容问题；
 * 下载时的中文文件名由页面 download 属性提供。
 */
import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

// 转换产物与清单文件不对外提供
const SKIP_DIRS = new Set(["转换"]);

// 与 scripts/check-sources.mjs 保持一致：相对路径统一用 / 分隔后取 sha1 前 10 位
const sourceId = (relPath) => crypto.createHash("sha1").update(relPath).digest("hex").slice(0, 10);

/** 递归复制本地音源脚本（只复制 .js，文件名替换为 ASCII id） */
const copyLocalSources = async (srcRoot, destRoot) => {
  const walk = async (dir, rel) => {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const relPath = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        await walk(path.join(dir, entry.name), relPath);
        continue;
      }
      if (!entry.isFile() || !entry.name.endsWith(".js")) continue;
      await fs.copyFile(path.join(dir, entry.name), path.join(destRoot, `${sourceId(relPath)}.js`));
    }
  };
  await walk(srcRoot, "");
};

export const prepareSources = async (root) => {
  const srcRoot = path.join(root, "sources");
  const destRoot = path.join(root, "public", "sources");
  if (!existsSync(srcRoot)) return;

  // 每次重建，避免已删除的音源残留在站点里
  await fs.rm(destRoot, { recursive: true, force: true });
  await fs.mkdir(destRoot, { recursive: true });

  await copyLocalSources(srcRoot, destRoot);
};
