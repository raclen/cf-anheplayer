"""从上游正式 Release 镜像 sources/一般 和 sources/优质 的 .js 文件。"""

import argparse
import hashlib
import io
import json
import os
from pathlib import Path, PureWindowsPath
import re
import stat
import sys
from unicodedata import normalize
from urllib.request import Request, urlopen
import zipfile


UPSTREAM = "guoyue2010/lxmusic-"
LATEST_URL = f"https://api.github.com/repos/{UPSTREAM}/releases/latest"
CATEGORIES = ("一般", "优质")
BASELINE_NAME = "lxmusic-release.json"
MAX_ARCHIVE_BYTES = 8 * 1024 * 1024
MAX_SCRIPT_BYTES = 2 * 1024 * 1024
MAX_UNPACKED_BYTES = 24 * 1024 * 1024
MAX_ENTRIES = 256


def fetch_bytes(url, limit):
    request = Request(url, headers={"User-Agent": "AnhePlayerSourceSync/1.0"})
    if url == LATEST_URL:
        request.add_header("Accept", "application/vnd.github+json")
        if token := os.getenv("GITHUB_TOKEN"):
            # 只认证 GitHub API 请求，不把仓库令牌发给 ZIP 下载地址或重定向目标。
            request.add_unredirected_header("Authorization", f"Bearer {token}")
    with urlopen(request, timeout=25) as response:
        data = response.read(limit + 1)
    if len(data) > limit:
        raise ValueError("下载内容超出大小上限")
    return data


def release_asset(release):
    if (
        not isinstance(release, dict)
        or release.get("draft") is not False
        or release.get("prerelease") is not False
    ):
        raise ValueError("上游未返回正式 Release")
    tag = release.get("tag_name")
    if not isinstance(tag, str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,63}", tag):
        raise ValueError("上游 Release 标签格式无效")

    assets = release.get("assets")
    if not isinstance(assets, list):
        raise ValueError("上游 Release 未返回资产清单")
    # 上游标签与 ZIP 资产名可能不一致（如标签 V120609 对应 V261209.zip），
    # 因此以唯一的 ZIP 资产名为准，并用它校验包内顶层目录。
    matching = [
        asset
        for asset in assets
        if isinstance(asset, dict) and isinstance(asset.get("name"), str) and asset["name"].endswith(".zip")
    ]
    if len(matching) != 1 or matching[0].get("state") != "uploaded":
        raise ValueError("上游未提供唯一且已上传的 ZIP 资产")

    asset = matching[0]
    name = asset["name"]
    root = name.removesuffix(".zip")
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,63}", root):
        raise ValueError("上游 ZIP 资产名格式无效")
    url = f"https://github.com/{UPSTREAM}/releases/download/{tag}/{name}"
    digest, size = asset.get("digest"), asset.get("size")
    if (
        asset.get("browser_download_url") != url
        or type(size) is not int
        or not 0 < size <= MAX_ARCHIVE_BYTES
        or not isinstance(digest, str)
        or not re.fullmatch(r"sha256:[0-9a-f]{64}", digest)
    ):
        raise ValueError("上游 ZIP 的下载地址、大小或 SHA-256 无效")
    return {"tag": tag, "sha256": digest.removeprefix("sha256:")}, url, size, root


def read_snapshot(data, root):
    snapshot = {category: {} for category in CATEGORIES}
    seen = set()
    # 上游旧包未置 UTF-8 标志，使用 GBK；Python 对带 UTF-8 标志的条目仍按 UTF-8 解码。
    with zipfile.ZipFile(io.BytesIO(data), metadata_encoding="gbk") as archive:
        entries = archive.infolist()
        if len(entries) > MAX_ENTRIES or sum(entry.file_size for entry in entries) > MAX_UNPACKED_BYTES:
            raise ValueError("ZIP 超出解压大小或条目数量上限")

        for entry in entries:
            name = entry.orig_filename
            is_dir = name.endswith("/")
            parts = name.removesuffix("/").split("/")
            if parts[0] != root or any(
                not part
                or part.endswith((".", " "))
                or len(part.encode("utf-8")) > 255
                or re.search(r'[\x00-\x1f\x7f\\:*?"<>|]', part)
                or PureWindowsPath(part).is_reserved()
                for part in parts
            ):
                raise ValueError("ZIP 中的路径非法，或不在 ZIP 资产名对应的顶层目录下")

            kind = stat.S_IFMT(entry.external_attr >> 16)
            key = tuple(normalize("NFC", part).casefold() for part in parts)
            if key in seen or kind not in (0, stat.S_IFDIR if is_dir else stat.S_IFREG):
                raise ValueError("ZIP 含有重复路径或非普通文件条目")
            seen.add(key)

            if is_dir or len(parts) < 3 or parts[1] not in snapshot or not parts[-1].endswith(".js"):
                continue
            if len(parts) != 3 or not 0 < entry.file_size <= MAX_SCRIPT_BYTES:
                raise ValueError("ZIP 音源必须是分类目录下非空且大小合规的 .js 文件")
            snapshot[parts[1]][parts[2]] = archive.read(entry)

    if any(not scripts for scripts in snapshot.values()):
        raise ValueError("ZIP 必须同时包含「一般」和「优质」两类音源，且两类均非空")
    return snapshot


def plan_mirror(sources_dir, snapshot):
    writes, removals = {}, []
    for category, scripts in snapshot.items():
        target = sources_dir / category
        if target.is_symlink() or target.is_junction() or (target.exists() and not target.is_dir()):
            raise ValueError(f"音源分类必须是普通目录：{category}")
        existing = {p.name: p for p in target.iterdir() if p.name.endswith(".js")} if target.exists() else {}
        if any(p.is_symlink() or not p.is_file() for p in existing.values()):
            raise ValueError(f"本地分类含有非普通 .js 文件：{category}")
        removals.extend(existing[name] for name in sorted(existing.keys() - scripts.keys()))
        for name, data in sorted(scripts.items()):
            if name not in existing or existing[name].read_bytes() != data:
                writes[target / name] = data
    return writes, removals


def sync(sources_dir, *, dry_run=False, fetch=fetch_bytes):
    if sources_dir.is_symlink() or sources_dir.is_junction() or not sources_dir.is_dir():
        raise ValueError("sources 必须是普通目录")
    baseline = sources_dir / BASELINE_NAME
    if baseline.is_symlink() or (baseline.exists() and not baseline.is_file()):
        raise ValueError("同步基线必须是普通文件")
    previous = json.loads(baseline.read_text(encoding="utf-8")) if baseline.exists() else None
    current, url, size, root = release_asset(json.loads(fetch(LATEST_URL, 1024 * 1024)))
    tag = current["tag"]
    if current == previous and not dry_run:
        print(f"[lxmusic] {tag} 标签与 SHA-256 未变化，跳过 ZIP 下载")
        return

    data = fetch(url, size)
    if len(data) != size or hashlib.sha256(data).hexdigest() != current["sha256"]:
        raise ValueError("ZIP 大小或 SHA-256 与 Release 元数据不一致")
    snapshot = read_snapshot(data, root)
    writes, removals = plan_mirror(sources_dir, snapshot)

    if not dry_run:
        # 先完成两类的全部校验再写入；先删旧名，兼容 Windows 上仅大小写变化的重命名。
        for path in removals:
            path.unlink()
        for path, content in writes.items():
            path.parent.mkdir(exist_ok=True)
            path.write_bytes(content)
        if current != previous:
            baseline.write_text(json.dumps(current, indent=2) + "\n", encoding="utf-8", newline="\n")

    counts = "，".join(f"{category} {len(snapshot[category])} 个" for category in CATEGORIES)
    mode = "仅预览，不写入" if dry_run else "已核对"
    print(f"[lxmusic] {tag} {mode}：{counts}；新增或覆盖 {len(writes)} 个，移除 {len(removals)} 个")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="校验最新 ZIP 并比较本地差异，不写入任何文件")
    args = parser.parse_args()
    try:
        sync(Path(__file__).resolve().parents[1] / "sources", dry_run=args.dry_run)
    except (OSError, ValueError, RuntimeError, zipfile.BadZipFile) as exc:
        print(f"[lxmusic] 同步失败：{exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
