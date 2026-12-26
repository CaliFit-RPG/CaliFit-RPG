#!/usr/bin/env python3
"""Minimal solid-color PNG icons for W0 (no image deps)."""
from __future__ import annotations

import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "public"


def png_rgb(width: int, height: int, rgb: tuple[int, int, int]) -> bytes:
    r, g, b = rgb
    raw = b"".join(bytes([0, r, g, b] + [r, g, b, 0] * (width - 1)) + b"\n" for _ in range(height))
    compressed = zlib.compress(raw, 9)

    def chunk(tag: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    return b"".join(
        [
            b"\x89PNG\r\n\x1a\n",
            chunk(b"IHDR", ihdr),
            chunk(b"IDAT", compressed),
            chunk(b"IEND", b""),
        ]
    )


def main() -> None:
    ROOT.mkdir(parents=True, exist_ok=True)
    color = (30, 58, 95)
    (ROOT / "icon-192.png").write_bytes(png_rgb(192, 192, color))
    (ROOT / "icon-512.png").write_bytes(png_rgb(512, 512, color))
    (ROOT / "icon-maskable-512.png").write_bytes(png_rgb(512, 512, (37, 99, 235)))


if __name__ == "__main__":
    main()