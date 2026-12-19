"""上游音源同步回归测试；不访问网络，也不执行 ZIP 内的脚本。"""

import hashlib
import io
import json
from pathlib import Path
import stat
import tempfile
import unittest
from unittest.mock import Mock
import zipfile

import sync_lxmusic_release as mirror


TAG = "V261208"
ZIP_URL = f"https://github.com/{mirror.UPSTREAM}/releases/download/{TAG}/{TAG}.zip"


class GbkZipInfo(zipfile.ZipInfo):
    # 模拟上游未置 UTF-8 标志的 GBK 中文路径。
    def _encodeFilenameFlags(self):
        return self.filename.encode("gbk"), self.flag_bits


def make_zip(files):
    stream = io.BytesIO()
    with zipfile.ZipFile(stream, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, data in files:
            archive.writestr(name, data)
    return stream.getvalue()


def fake_upstream(archive, *, advertised=None, tag=TAG, asset_name=None):
    advertised = archive if advertised is None else advertised
    asset_name = asset_name or f"{tag}.zip"
    zip_url = f"https://github.com/{mirror.UPSTREAM}/releases/download/{tag}/{asset_name}"
    checksum = hashlib.sha256(advertised).hexdigest()
    metadata = {
        "tag_name": tag,
        "draft": False,
        "prerelease": False,
        "assets": [{
            "name": asset_name, "state": "uploaded", "size": len(advertised),
            "digest": f"sha256:{checksum}", "browser_download_url": zip_url,
        }],
    }
    responses = {mirror.LATEST_URL: json.dumps(metadata).encode(), zip_url: archive}
    fetch = Mock(side_effect=lambda url, _limit: responses[url])
    return fetch, {"tag": tag, "sha256": checksum}


def valid_archive(new=b"// v2", quality=b"// quality"):
    return make_zip([
        (GbkZipInfo(f"{TAG}/一般/一般音源.js"), new),
        (f"{TAG}/优质/优质音源.js", quality),
        (f"{TAG}/标准/保留.js", b"// do not import"),
        (f"{TAG}/一般/说明.txt", b"not a source"),
    ])


class SyncReleaseTest(unittest.TestCase):
    def setUp(self):
        repo = Path(__file__).resolve().parents[1]
        temp_root = (repo / "temp").resolve()
        self.assertEqual(temp_root.parent, repo)
        temp_root.mkdir(exist_ok=True)
        self.sources = Path(self.enterContext(tempfile.TemporaryDirectory(dir=temp_root))) / "sources"
        self.marker = self.sources / mirror.BASELINE_NAME
        self.write("一般/一般音源.js", b"// v1")
        self.write("一般/删除.js", b"// old")
        self.write("一般/说明.txt", b"keep this note")
        self.write("优质/手工保留/嵌套.js", b"// outside mirrored level")
        self.write("标准/保留.js", b"// standard")
        self.write("未纳入同步的清单.json", b"[]\n")

    def write(self, relative, data):
        target = self.sources / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)

    def tree(self):
        return {p.relative_to(self.sources).as_posix(): p.read_bytes() for p in self.sources.rglob("*") if p.is_file()}

    def test_mirrors_only_managed_scripts_and_skips_unchanged_zip(self):
        fetch, baseline = fake_upstream(valid_archive())
        mirror.sync(self.sources, fetch=fetch)
        self.assertEqual([call.args[0] for call in fetch.call_args_list], [mirror.LATEST_URL, ZIP_URL])
        files = self.tree()
        self.assertEqual(json.loads(files.pop(mirror.BASELINE_NAME)), baseline)
        self.assertEqual(files, {
            "一般/一般音源.js": b"// v2",
            "一般/说明.txt": b"keep this note",
            "优质/优质音源.js": b"// quality",
            "优质/手工保留/嵌套.js": b"// outside mirrored level",
            "标准/保留.js": b"// standard",
            "未纳入同步的清单.json": b"[]\n",
        })

        fetch.reset_mock()
        before = self.tree()
        mirror.sync(self.sources, fetch=fetch)
        fetch.assert_called_once_with(mirror.LATEST_URL, 1024 * 1024)
        self.assertEqual(self.tree(), before)

    def test_asset_name_and_zip_root_may_differ_from_tag(self):
        # 上游曾出现标签 V120609 与资产 V261209.zip 不一致，包内顶层目录以资产名为准。
        tag, root = "V120609", "V261209"
        archive = make_zip([
            (GbkZipInfo(f"{root}/一般/一般音源.js"), b"// new"),
            (f"{root}/优质/优质音源.js", b"// quality"),
        ])
        fetch, baseline = fake_upstream(archive, tag=tag, asset_name=f"{root}.zip")
        mirror.sync(self.sources, fetch=fetch)
        self.assertEqual(json.loads(self.marker.read_bytes()), baseline)
        self.assertEqual(baseline["tag"], tag)
        self.assertEqual(self.tree()["一般/一般音源.js"], b"// new")

    def test_zip_asset_must_be_unique(self):
        metadata = {
            "tag_name": TAG,
            "draft": False,
            "prerelease": False,
            "assets": [
                {"name": f"{TAG}.zip", "state": "uploaded"},
                {"name": "extra.zip", "state": "uploaded"},
            ],
        }
        with self.assertRaisesRegex(ValueError, "唯一"):
            mirror.release_asset(metadata)

    def test_dry_run_does_not_write_and_same_tag_with_new_digest_resyncs(self):
        first, previous = fake_upstream(valid_archive())
        mirror.sync(self.sources, fetch=first)
        second, current = fake_upstream(valid_archive(new=b"// v3"))
        self.assertNotEqual(current["sha256"], previous["sha256"])
        before = self.tree()
        mirror.sync(self.sources, dry_run=True, fetch=second)
        self.assertEqual(self.tree(), before)
        mirror.sync(self.sources, fetch=second)
        self.assertEqual(self.tree()["一般/一般音源.js"], b"// v3")
        self.assertEqual(json.loads(self.marker.read_bytes()), current)

    def test_same_tag_and_digest_can_still_be_previewed(self):
        fetch, baseline = fake_upstream(valid_archive())
        self.marker.write_text(json.dumps(baseline), encoding="utf-8")
        before = self.tree()
        mirror.sync(self.sources, dry_run=True, fetch=fetch)
        self.assertEqual([call.args[0] for call in fetch.call_args_list], [mirror.LATEST_URL, ZIP_URL])
        self.assertEqual(self.tree(), before)

    def test_digest_mismatch_keeps_both_categories_and_baseline(self):
        first, _ = fake_upstream(valid_archive())
        mirror.sync(self.sources, fetch=first)
        before = self.tree()
        archive = valid_archive(new=b"// v3")
        fetch, _ = fake_upstream(archive[:-1] + b"x", advertised=archive)
        with self.assertRaisesRegex(ValueError, "SHA-256"):
            mirror.sync(self.sources, fetch=fetch)
        self.assertEqual(self.tree(), before)

    def test_invalid_archive_never_applies_partial_changes(self):
        first, _ = fake_upstream(valid_archive())
        mirror.sync(self.sources, fetch=first)
        before = self.tree()
        valid = (f"{TAG}/一般/new.js", b"// new")
        quality = (f"{TAG}/优质/new.js", b"// quality")
        link = zipfile.ZipInfo(f"{TAG}/优质/link.js")
        link.create_system = 3
        link.external_attr = stat.S_IFLNK << 16
        cases = [
            ([valid], "两类均非空"),
            ([valid, quality, ("unrelated/readme.txt", b"unexpected root")], "顶层目录"),
            ([valid, quality, (f"{TAG}/一般/NEW.js", b"duplicate")], "重复路径"),
            ([valid, quality, (link, b"not a regular file")], "非普通文件"),
        ]
        for entries, message in cases:
            with self.subTest(message=message):
                fetch, _ = fake_upstream(make_zip(entries))
                with self.assertRaisesRegex(ValueError, message):
                    mirror.sync(self.sources, fetch=fetch)
                self.assertEqual(self.tree(), before)

    def test_download_failure_does_not_create_baseline_or_touch_scripts(self):
        fetch, _ = fake_upstream(valid_archive())
        before = self.tree()
        fetch.side_effect = [fetch.side_effect(mirror.LATEST_URL, 0), OSError("download failed")]
        with self.assertRaisesRegex(OSError, "download failed"):
            mirror.sync(self.sources, fetch=fetch)
        self.assertEqual(self.tree(), before)


if __name__ == "__main__":
    unittest.main()
