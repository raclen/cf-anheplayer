"""按上游 README「在线导入」章节全量同步 sources/remote.json。"""

import argparse
import json
from pathlib import Path
import re
import sys
from urllib.request import Request, urlopen


README_URL = "https://raw.githubusercontent.com/pdone/lx-music-source/main/README.md"
SOURCE_PREFIX = "https://raw.githubusercontent.com/pdone/lx-music-source/main/"
UPSTREAM_MIRROR_PREFIX = "https://gh-proxy.org/"
LOCAL_MIRROR_PREFIX = "https://ghproxy.net/"
MAX_README_BYTES = 1024 * 1024
ID_PATTERN = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,63}\Z")
SECTION_TITLE = "## 在线导入"
HEADING = re.compile(r"^###\s+(.+?)\s*\Z")
CODE_BLOCK = re.compile(r"```[^\n]*\n(.*?)\n```", re.S)


def fetch_bytes(url, limit):
    request = Request(url, headers={"User-Agent": "AnhePlayerRemoteSync/1.0"})
    with urlopen(request, timeout=25) as response:
        data = response.read(limit + 1)
    if len(data) > limit:
        raise ValueError("上游 README 超出大小上限")
    return data


def source_id(url):
    """校验上游 GitHub 原始链接，返回音源 ID。"""
    if not isinstance(url, str) or not url.startswith(SOURCE_PREFIX) or not url.endswith("/latest.js"):
        raise ValueError(f"不是合法的上游音源链接：{url!r}")
    identifier = url[len(SOURCE_PREFIX) : -len("/latest.js")]
    if not ID_PATTERN.fullmatch(identifier):
        raise ValueError(f"上游音源 ID 格式无效：{identifier!r}")
    return identifier


def read_section(readme):
    lines = readme.splitlines()
    try:
        start = next(index for index, line in enumerate(lines) if line.strip() == SECTION_TITLE)
    except StopIteration as exc:
        raise ValueError("上游 README 缺少「在线导入」章节") from exc
    for index in range(start + 1, len(lines)):
        if lines[index].startswith("## "):
            return lines[start + 1 : index]
    return lines[start + 1 :]


def parse_readme(readme):
    """从 README 章节中提取音源；每个 ### 标题下应有两个代码块。"""
    entries = []
    headings = []
    current = None
    for line in read_section(readme):
        match = HEADING.match(line)
        if match:
            if current is not None:
                headings.append(current)
            current = (match.group(1).strip(), [])
        elif current is not None:
            current[1].append(line)
    if current is not None:
        headings.append(current)

    for title, body in headings:
        codes = [block.strip() for block in CODE_BLOCK.findall("\n".join(body))]
        if not codes:
            # 「其他加速站点」等说明性小节没有代码块，不参与同步。
            continue
        if len(codes) != 2:
            raise ValueError(f"音源 {title!r} 应有两个代码块，实际 {len(codes)} 个")
        identifier = source_id(codes[0])
        if not codes[1].startswith(UPSTREAM_MIRROR_PREFIX):
            raise ValueError(f"音源 {identifier!r} 的加速链接格式无效")
        mirror_path = codes[1].removeprefix(UPSTREAM_MIRROR_PREFIX)
        if source_id(f"https://{mirror_path}") != identifier:
            raise ValueError(f"音源 {identifier!r} 的原始链接与加速链接不一致")
        if not title:
            raise ValueError(f"音源 {identifier!r} 缺少标题")
        entries.append({
            "id": identifier,
            "title": title,
            "category": "在线",
            "url": codes[0],
            "mirror": LOCAL_MIRROR_PREFIX + codes[1].removeprefix(UPSTREAM_MIRROR_PREFIX),
            "homepage": f"https://github.com/pdone/lx-music-source#{identifier}",
        })

    if not entries:
        raise ValueError("上游 README 中未解析到任何在线音源")
    identifiers = [entry["id"] for entry in entries]
    if len(identifiers) != len(set(identifiers)):
        raise ValueError("上游 README 中存在重复的在线音源")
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


def sync(remote_path, *, dry_run=False, fetch=fetch_bytes, readme_text=None):
    if remote_path.is_symlink() or (remote_path.exists() and not remote_path.is_file()):
        raise ValueError("在线音源清单必须是普通文件")
    text = readme_text if readme_text is not None else fetch(README_URL, MAX_README_BYTES).decode("utf-8")
    if not isinstance(text, str):
        raise ValueError("上游 README 不是 UTF-8 文本")
    current = json.loads(remote_path.read_text(encoding="utf-8"))
    plan = plan_sync(current, parse_readme(text))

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
    parser.add_argument("--readme-file", type=Path, help="从本地 README 读取（离线验证用）")
    args = parser.parse_args()
    try:
        text = args.readme_file.read_text(encoding="utf-8") if args.readme_file else None
        sync(
            Path(__file__).resolve().parents[1] / "sources" / "remote.json",
            dry_run=args.dry_run,
            readme_text=text,
        )
    except (OSError, ValueError, json.JSONDecodeError, UnicodeDecodeError) as exc:
        print(f"[remote] 同步失败：{exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
