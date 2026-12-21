import importlib.util
import struct
import sys
import unittest
import zlib
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VOID_ELEMENTS = {
    "area",
    "base",
    "br",
    "col",
    "embed",
    "hr",
    "img",
    "input",
    "link",
    "meta",
    "param",
    "source",
    "track",
    "wbr",
}


class BalancedMarkupParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.stack = []
        self.errors = []

    def handle_starttag(self, tag, attrs):
        if tag not in VOID_ELEMENTS:
            self.stack.append(tag)

    def handle_startendtag(self, tag, attrs):
        pass

    def handle_endtag(self, tag):
        if not self.stack:
            self.errors.append(f"unexpected closing tag: {tag}")
            return
        if self.stack[-1] == tag:
            self.stack.pop()
            return
        self.errors.append(f"closing tag {tag} does not match {self.stack[-1]}")
        if tag in self.stack:
            while self.stack and self.stack[-1] != tag:
                self.stack.pop()
            if self.stack:
                self.stack.pop()


class MarkupTests(unittest.TestCase):
    def test_html_tags_are_balanced(self):
        for name in ("options.html", "popup.html"):
            with self.subTest(page=name):
                parser = BalancedMarkupParser()
                parser.feed((ROOT / name).read_text(encoding="utf-8"))
                parser.close()
                self.assertEqual(parser.errors, [])
                self.assertEqual(parser.stack, [])

    def test_options_help_preserves_url_examples(self):
        html = (ROOT / "options.html").read_text(encoding="utf-8")
        self.assertIn("<summary>URL pattern help</summary>", html)
        self.assertIn("<code>https://example.com/login*</code>", html)
        self.assertIn("<code>*://example.com/*</code>", html)
        self.assertIn("<code>https://*.example.com/login</code>", html)

    def test_popup_toggle_has_one_label(self):
        html = (ROOT / "popup.html").read_text(encoding="utf-8")
        self.assertIn("<strong>Auto Login</strong>", html)
        self.assertIn("<span>On</span>", html)


class IconTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        sys.dont_write_bytecode = True
        spec = importlib.util.spec_from_file_location(
            "make_icons", ROOT / "tools" / "make_icons.py"
        )
        cls.icons = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.icons)

    def decode_raw_png(self, path):
        data = path.read_bytes()
        self.assertEqual(data[:8], b"\x89PNG\r\n\x1a\n")
        position = 8
        compressed = bytearray()
        width = None
        height = None
        while position < len(data):
            length = struct.unpack(">I", data[position : position + 4])[0]
            tag = data[position + 4 : position + 8]
            payload = data[position + 8 : position + 8 + length]
            if tag == b"IHDR":
                width, height = struct.unpack(">II", payload[:8])
            if tag == b"IDAT":
                compressed.extend(payload)
            position += length + 12
        return width, height, zlib.decompress(compressed)

    def test_checked_in_icons_match_generator_pixels(self):
        for size in self.icons.SIZES:
            with self.subTest(size=size):
                width, height, raw = self.decode_raw_png(
                    ROOT / "icons" / f"icon{size}.png"
                )
                self.assertEqual((width, height), (size, size))
                self.assertEqual(raw, self.icons.render(size))


if __name__ == "__main__":
    unittest.main()
