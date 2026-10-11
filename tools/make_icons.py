#!/usr/bin/env python3
"""Generate the Auto Login extension icons (pure stdlib, no PIL required).

Renders a white key glyph on an indigo rounded square at the sizes Chrome
expects, with 4x supersampled anti-aliasing.

Usage: python3 tools/make_icons.py
"""

import struct
import zlib
from pathlib import Path

BG = (76, 111, 255)  # indigo #4C6FFF
FG = (255, 255, 255)  # white
SIZES = (16, 32, 48, 128)
OUT_DIR = Path(__file__).resolve().parent.parent / "icons"


def in_background(x: float, y: float) -> bool:
    """Rounded square covering [0.04, 0.96] with corner radius 0.22."""
    m = 0.04
    r = 0.22
    if not (m <= x <= 1 - m and m <= y <= 1 - m):
        return False
    cx = min(x - m, 1 - m - x)  # distance to the nearest vertical edge
    cy = min(y - m, 1 - m - y)  # distance to the nearest horizontal edge
    if cx >= r or cy >= r:
        return True  # not in a corner zone
    dx, dy = r - cx, r - cy
    return dx * dx + dy * dy <= r * r


def in_glyph(x: float, y: float) -> bool:
    """White key: ring + shaft + tooth."""
    dx, dy = x - 0.5, y - 0.40
    d = (dx * dx + dy * dy) ** 0.5
    if abs(d - 0.155) <= 0.052:  # ring
        return True
    if 0.472 <= x <= 0.528 and 0.545 <= y <= 0.80:  # shaft
        return True
    if 0.528 <= x <= 0.615 and 0.715 <= y <= 0.775:  # tooth
        return True
    return False


def render(size: int, ss: int = 4) -> bytes:
    """Render one icon as raw PNG scanlines (filter 0, RGBA)."""
    total = size * ss
    data = bytearray()
    for py in range(size):
        data.append(0)  # PNG filter type: None
        for px in range(size):
            alpha = 0
            cr = cg = cb = 0
            for sy in range(ss):
                for sx in range(ss):
                    x = (px * ss + sx + 0.5) / total
                    y = (py * ss + sy + 0.5) / total
                    if in_background(x, y):
                        alpha += 1
                        if in_glyph(x, y):
                            cr += FG[0]
                            cg += FG[1]
                            cb += FG[2]
                        else:
                            cr += BG[0]
                            cg += BG[1]
                            cb += BG[2]
            n = ss * ss
            if alpha:
                data += bytes(
                    (
                        round(cr / alpha),
                        round(cg / alpha),
                        round(cb / alpha),
                        round(255 * alpha / n),
                    )
                )
            else:
                data += b"\x00\x00\x00\x00"
    return bytes(data)


def encode_png(width: int, height: int, raw: bytes) -> bytes:
    def chunk(tag: bytes, payload: bytes) -> bytes:
        return (
            struct.pack(">I", len(payload))
            + tag
            + payload
            + struct.pack(">I", zlib.crc32(tag + payload) & 0xFFFFFFFF)
        )

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)  # 8-bit RGBA
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for size in SIZES:
        path = OUT_DIR / f"icon{size}.png"
        path.write_bytes(encode_png(size, size, render(size)))
        print(f"wrote {path}")


if __name__ == "__main__":
    main()
