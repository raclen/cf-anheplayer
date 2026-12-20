"""按 lxmusic.app/sources 页面同步 sources/remote.json。"""

import argparse
import json
from html.parser import HTMLParser
from pathlib import Path
import re
import sys
from urllib.request import Request, urlopen


PAGE_URL = "https://lxmusic.app/sources"
RAW_PREFIX = "https://raw.githubusercontent.com/"
MIRROR_PREFIX = "https://ghproxy.net/"
HOMEPAGE = "https://lxmusic.app/sources"
MAX_PAGE_BYTES = 4 * 1024 * 1024
ID_PATTERN = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,63}\Z")


def fetch_bytes(url, limit):
    request = Request(url, headers={"User-Agent": "AnhePlayerRemoteSync/1.0"})
    with urlopen(request, timeout=25) as response:
        data = response.read(limit + 1)
    if len(data) > limit:
        raise ValueError("上游页面超出大小上限")
    return data


def source_id(url):
    """校验 GitHub 原始链接，返回音源 ID。"""
    if not isinstance(url, str) or not url.startswith(RAW_PREFIX) or not url.endswith("/latest.js"):
        raise ValueError(f"不是合法的上游音源链接：{url!r}")
    parts = url[len(RAW_PREFIX) : -len("/latest.js")].split("/")
    # owner / repo / branch / id，至少四段
    if len(parts) < 4:
        raise ValueError(f"上游音源链接结构无效：{url!r}")
    identifier = parts[-1]
    if not ID_PATTERN.fullmatch(identifier):
        raise ValueError(f"上游音源 ID 格式无效：{identifier!r}")
    return identifier


class SourcesPageParser(HTMLParser):
    """解析页面中的 source-row：名称与两条 data-copy 链接。"""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.rows = []
        self._row = None
        self._div_depth = 0
        self._name_depth = 0
        self._version_depth = 0

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        classes = set((attributes.get("class") or "").split())
        if self._row is None:
            if tag == "div" and "source-row" in classes:
                self._row = {"name": "", "urls": []}
                self._div_depth = 1
            return
        if tag == "div":
            self._div_depth += 1
        elif tag == "p" and "source-name" in classes:
            self._name_depth += 1
        elif tag == "span" and "source-ver" in classes:
            self._version_depth += 1
        elif tag == "button" and "source-copy" in classes:
            url = (attributes.get("data-copy") or "").strip()
            if url:
                self._row["urls"].append(url)

    def handle_endtag(self, tag):
        if self._row is None:
            return
        if tag == "p" and self._name_depth:
            self._name_depth -= 1
        elif tag == "span" and self._version_depth:
            self._version_depth -= 1
        elif tag == "div":
            self._div_depth -= 1
            if self._div_depth == 0:
                self.rows.append(self._row)
                self._row = None

    def handle_data(self, data):
        if self._row is not None and self._name_depth and not self._version_depth:
            self._row["name"] += data


def parse_page(html):
    """从页面中提取音源；每条音源应有一个名称与原始/加速两条链接。"""
    parser = SourcesPageParser()
    parser.feed(html)
    parser.close()

    entries = []
    for row in parser.rows:
        title = " ".join(row["name"].split())
        if not title:
            raise ValueError("存在缺少名称的在线音源")
        urls = row["urls"]
        raw = [url for url in urls if url.startswith(RAW_PREFIX)]
        mirror = [url for url in urls if url.startswith(MIRROR_PREFIX)]
        if len(raw) != 1 or len(mirror) != 1:
            raise ValueError(f"音源 {title!r} 的原始链接或加速链接缺失")
        identifier = source_id(raw[0])
        if mirror[0] != MIRROR_PREFIX + raw[0].removeprefix("https://"):
            raise ValueError(f"音源 {identifier!r} 的原始链接与加速链接不一致")
        entries.append({
            "id": identifier,
            "title": title,
            "category": "在线",
            "url": raw[0],
            "mirror": mirror[0],
            "homepage": HOMEPAGE,
        })

    if not entries:
        raise ValueError("上游页面中未解析到任何在线音源")
    identifiers = [entry["id"] for entry in entries]
    if len(identifiers) != len(set(identifiers)):
        raise ValueError("上游页面中存在重复的在线音源")
    return entries


def plan_sync(current, entries):
    """以上游清单为准：保留已有条目的中文显示名与自定义字段。"""
    if not isinstance(current, list):
        raise ValueError("本地音源清单必须是数组")
    existing = {}
    for entry in current:
        if not isinstance(entry, dict) or not isinstance(entry.get("id"), str) or not entry["id"]:
            raise ValueError("本地音源清单含有无效条目")
        if entry["id"] in existing:
            raise ValueError(f"本地音源清单存在重复 ID：{entry['id']}")
        existing[entry["id"]] = entry

    result, added, removed, changed = [], [], [], []
    for entry in entries:
        previous = existing.get(entry["id"])
        if previous is None:
            added.append(entry["id"])
            result.append(entry)
            continue
        merged = {**previous, **entry}
        if isinstance(previous.get("title"), str) and previous["title"].strip():
            merged["title"] = previous["title"]
        result.append(merged)
        # 显示名是有意保留的本地定制，不算上游字段变更。
        managed = ("url", "mirror", "homepage", "category")
        if any(previous.get(key) != entry[key] for key in managed):
            changed.append(entry["id"])

    removed = sorted(set(existing) - {entry["id"] for entry in entries})
    return {"entries": result, "added": added, "removed": removed, "changed": changed}


def sync(remote_path, *, dry_run=False, fetch=fetch_bytes, page_text=None):
    if remote_path.is_symlink() or (remote_path.exists() and not remote_path.is_file()):
        raise ValueError("在线音源清单必须是普通文件")
    text = page_text if page_text is not None else fetch(PAGE_URL, MAX_PAGE_BYTES).decode("utf-8")
    if not isinstance(text, str):
        raise ValueError("上游页面不是 UTF-8 文本")
    current = json.loads(remote_path.read_text(encoding="utf-8"))
    plan = plan_sync(current, parse_page(text))

    labels = {"added": "新增", "removed": "移除", "changed": "更新"}
    details = "，".join(
        f"{labels[key]} {len(plan[key])}（{', '.join(plan[key])}）"
        for key in ("added", "removed", "changed") if plan[key]
    )
    mode = "仅预览，不写入" if dry_run else "已写入"
    print(f"[remote] 共 {len(plan['entries'])} 个在线音源，{mode}{'；' + details if details else '；无变化'}")

    if not dry_run:
        remote_path.write_text(
            json.dumps(plan["entries"], ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
            newline="\n",
        )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="只对比上游差异，不写入文件")
    parser.add_argument("--page-file", type=Path, help="从本地页面读取（离线验证用）")
    args = parser.parse_args()
    try:
        text = args.page_file.read_text(encoding="utf-8") if args.page_file else None
        sync(
            Path(__file__).resolve().parents[1] / "sources" / "remote.json",
            dry_run=args.dry_run,
            page_text=text,
        )
    except (OSError, ValueError, json.JSONDecodeError, UnicodeDecodeError) as exc:
        print(f"[remote] 同步失败：{exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
