"""在线音源清单同步回归测试；不访问网络。"""

import json
from pathlib import Path
import tempfile
import unittest

import sync_lxmusic_app_remote as mirror


PAGE = """<!doctype html>
<html><body>
<div class="source-list">
  <div class="source-row">
    <div class="source-id">
      <p class="source-name">Fish Music<span class="source-ver">1.10.0</span></p>
      <div class="source-platforms"><span class="on" aria-label="KW 支持">KW</span></div>
    </div>
    <div class="source-actions">
      <button class="copy source-copy alt" type="button" data-copy="https://ghproxy.net/raw.githubusercontent.com/tfappstore/lx-music-source/main/fish/latest.js">复制加速链接</button>
      <button class="copy source-copy" type="button" data-copy="https://raw.githubusercontent.com/tfappstore/lx-music-source/main/fish/latest.js">复制原始链接</button>
    </div>
  </div>
  <div class="source-row">
    <div class="source-id">
      <p class="source-name">Grass<span class="source-ver">v2</span></p>
    </div>
    <div class="source-actions">
      <button class="copy source-copy alt" type="button" data-copy="https://ghproxy.net/raw.githubusercontent.com/tfappstore/lx-music-source/main/grass/latest.js">复制加速链接</button>
      <button class="copy source-copy" type="button" data-copy="https://raw.githubusercontent.com/tfappstore/lx-music-source/main/grass/latest.js">复制原始链接</button>
    </div>
  </div>
</div>
</body></html>
"""


class SyncRemoteTest(unittest.TestCase):
    def setUp(self):
        repo = Path(__file__).resolve().parents[1]
        temp_root = (repo / "temp").resolve()
        self.assertEqual(temp_root.parent, repo)
        temp_root.mkdir(exist_ok=True)
        self.remote = Path(self.enterContext(tempfile.TemporaryDirectory(dir=temp_root))) / "remote.json"
        self.remote.write_text("[]\n", encoding="utf-8")

    def test_parse_page(self):
        entries = mirror.parse_page(PAGE)
        self.assertEqual([entry["id"] for entry in entries], ["fish", "grass"])
        self.assertEqual(entries[0]["title"], "Fish Music")
        self.assertEqual(entries[0]["url"], "https://raw.githubusercontent.com/tfappstore/lx-music-source/main/fish/latest.js")
        self.assertEqual(
            entries[0]["mirror"],
            "https://ghproxy.net/raw.githubusercontent.com/tfappstore/lx-music-source/main/fish/latest.js",
        )
        self.assertEqual(entries[0]["homepage"], "https://lxmusic.app/sources")
        self.assertEqual(entries[0]["category"], "在线")

    def test_sync_replaces_list_and_preserves_display_title(self):
        self.remote.write_text(json.dumps([
            {"id": "grass", "title": "Grass（青草）", "category": "在线", "note": "手工备注",
             "url": "https://example.invalid/old.js"},
            {"id": "lx", "title": "LX", "category": "在线", "url": "https://example.invalid/lx.js"},
        ], ensure_ascii=False), encoding="utf-8")

        mirror.sync(self.remote, page_text=PAGE)

        entries = json.loads(self.remote.read_text(encoding="utf-8"))
        self.assertEqual([entry["id"] for entry in entries], ["fish", "grass"])
        self.assertEqual(entries[0]["title"], "Fish Music")
        self.assertEqual(entries[1]["title"], "Grass（青草）")
        self.assertEqual(entries[1]["note"], "手工备注")
        self.assertEqual(
            entries[1]["url"],
            "https://raw.githubusercontent.com/tfappstore/lx-music-source/main/grass/latest.js",
        )
        self.assertNotIn("lx", {entry["id"] for entry in entries})
        self.assertTrue(self.remote.read_text(encoding="utf-8").endswith("\n"))

    def test_preserved_title_is_not_reported_as_upstream_change(self):
        entries = mirror.parse_page(PAGE)
        existing = [{**entries[1], "title": "Grass（青草）"}]
        plan = mirror.plan_sync(existing, entries)
        self.assertEqual(plan["changed"], [])
        grass = next(entry for entry in plan["entries"] if entry["id"] == "grass")
        self.assertEqual(grass["title"], "Grass（青草）")

    def test_dry_run_does_not_write(self):
        before = self.remote.read_bytes()
        mirror.sync(self.remote, dry_run=True, page_text=PAGE)
        self.assertEqual(self.remote.read_bytes(), before)

    def test_rejects_invalid_mirror(self):
        bad = PAGE.replace(
            "https://ghproxy.net/raw.githubusercontent.com/tfappstore/lx-music-source/main/fish/latest.js",
            "https://example.invalid/fish/latest.js",
        )
        with self.assertRaises(ValueError):
            mirror.parse_page(bad)

    def test_rejects_empty_page(self):
        with self.assertRaises(ValueError):
            mirror.parse_page("<html><body>no sources</body></html>")


if __name__ == "__main__":
    unittest.main()
