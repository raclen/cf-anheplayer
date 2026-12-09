"""在线音源清单同步回归测试；不访问网络。"""

import json
from pathlib import Path
import tempfile
import unittest

import sync_pdone_remote as mirror


README = """# lx-music-source

## 在线导入

### Fish

```
https://raw.githubusercontent.com/pdone/lx-music-source/main/fish/latest.js
```

```
https://gh-proxy.org/raw.githubusercontent.com/pdone/lx-music-source/main/fish/latest.js
```

### Grass

```
https://raw.githubusercontent.com/pdone/lx-music-source/main/grass/latest.js
```

```
https://gh-proxy.org/raw.githubusercontent.com/pdone/lx-music-source/main/grass/latest.js
```

### 其他加速站点

- https://ghproxy.net/

## 音源可用性

### 不应解析

```
https://raw.githubusercontent.com/pdone/lx-music-source/main/ignored/latest.js
```
"""


class SyncRemoteTest(unittest.TestCase):
    def setUp(self):
        repo = Path(__file__).resolve().parents[1]
        temp_root = (repo / "temp").resolve()
        self.assertEqual(temp_root.parent, repo)
        temp_root.mkdir(exist_ok=True)
        self.remote = Path(self.enterContext(tempfile.TemporaryDirectory(dir=temp_root))) / "remote.json"
        self.remote.write_text("[]\n", encoding="utf-8")

    def test_parse_readme_from_subscription_section_only(self):
        entries = mirror.parse_readme(README)
        self.assertEqual([entry["id"] for entry in entries], ["fish", "grass"])
        self.assertEqual(entries[0]["title"], "Fish")
        self.assertEqual(entries[0]["url"], "https://raw.githubusercontent.com/pdone/lx-music-source/main/fish/latest.js")
        self.assertEqual(
            entries[0]["mirror"],
            "https://ghproxy.net/raw.githubusercontent.com/pdone/lx-music-source/main/fish/latest.js",
        )
        self.assertEqual(entries[0]["homepage"], "https://github.com/pdone/lx-music-source#fish")

    def test_sync_replaces_list_and_preserves_display_title(self):
        self.remote.write_text(json.dumps([
            {"id": "grass", "title": "Grass（青草）", "category": "在线", "note": "手工备注",
             "url": "https://example.invalid/old.js"},
            {"id": "lx", "title": "LX", "category": "在线", "url": "https://example.invalid/lx.js"},
        ], ensure_ascii=False), encoding="utf-8")

        mirror.sync(self.remote, readme_text=README)

        entries = json.loads(self.remote.read_text(encoding="utf-8"))
        self.assertEqual([entry["id"] for entry in entries], ["fish", "grass"])
        self.assertEqual(entries[0]["title"], "Fish")
        self.assertEqual(entries[1]["title"], "Grass（青草）")
        self.assertEqual(entries[1]["note"], "手工备注")
        self.assertEqual(
            entries[1]["url"],
            "https://raw.githubusercontent.com/pdone/lx-music-source/main/grass/latest.js",
        )
        self.assertNotIn("lx", {entry["id"] for entry in entries})
        self.assertTrue(self.remote.read_text(encoding="utf-8").endswith("\n"))

    def test_preserved_title_is_not_reported_as_upstream_change(self):
        entries = mirror.parse_readme(README)
        existing = [{**entries[1], "title": "Grass（青草）"}]
        plan = mirror.plan_sync(existing, entries)
        self.assertEqual(plan["changed"], [])
        grass = next(entry for entry in plan["entries"] if entry["id"] == "grass")
        self.assertEqual(grass["title"], "Grass（青草）")

    def test_dry_run_does_not_write(self):
        before = self.remote.read_bytes()
        mirror.sync(self.remote, dry_run=True, readme_text=README)
        self.assertEqual(self.remote.read_bytes(), before)

    def test_rejects_invalid_mirror(self):
        bad = README.replace(
            "https://gh-proxy.org/raw.githubusercontent.com/pdone/lx-music-source/main/fish/latest.js",
            "https://example.invalid/fish/latest.js",
        )
        with self.assertRaises(ValueError):
            mirror.parse_readme(bad)


if __name__ == "__main__":
    unittest.main()
